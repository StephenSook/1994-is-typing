"""Tests with real connections that call at the same moment. A test inside one connection cannot see these."""
import concurrent.futures as cf, subprocess

SETUP = """
select t.program(); select t.keys();
create table t.now_shop as select g.id, g.key from t.guest() g;
create function t.a() returns t.shop language sql stable as $$ select (id, key)::t.shop from t.now_shop $$;
create table t.now_machine (m t.machine);
create function t.m() returns t.machine language sql stable as $$ select m from t.now_machine $$;
"""


class Race:
    def __init__(self, pg, db, base):
        self.pg, self.db = pg, db
        pg.run("createdb", "-U", "postgres", "-T", base, db)
        self.sql(SETUP)

    def sql(self, text):
        return self.pg.sql(self.db, "-c", "set client_min_messages = warning", *[a for part in text.split("\n--\n") for a in ("-c", part)]).strip()

    def at_once(self, calls):
        """Each call in a connection of its own. They all wait for the same moment. The answer is (worked, text) for each."""
        start = self.sql("select clock_timestamp() + interval '400 milliseconds'")

        def one(call):
            r = subprocess.run([self.pg.bin / "psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-U", "postgres", "-d", self.db,
                                "-c", f"do $$ begin perform pg_sleep_until('{start}'); end $$", *[a for c in call for a in ("-c", c)]], env=self.pg.env, capture_output=True, text=True)
            return r.returncode == 0, (r.stdout + r.stderr).strip()
        with cf.ThreadPoolExecutor(len(calls)) as pool:
            return list(pool.map(one, calls))


def two_claims_one_winner(r):
    r.sql("select t.add(t.a(), t.id(1), 'ONE'); insert into t.now_machine select t.boot((t.a()).id)")
    got = r.at_once([["select t.claim(t.m()) ->> 'attempt'"]] * 6)
    yield all(x == (True, "1") for x in got), "one runner that asks six times has one try", got
    # Each time the runner falls over, the next one gets a new try, and only the newest one counts.
    for n in range(2, 7):
        r.sql("update t.now_machine set m = t.again(m)\n--\nselect t.claim(t.m())")
    yield r.sql("select count(*) from private.attempts where outcome is null") == "1", "and one of them holds the line"
    got = r.at_once([[f"select t.checking(t.m(), jsonb_build_object('jobId', t.id(1), 'attempt', {n})) ->> 'state'"] for n in range(1, 7)])
    yield [ok for ok, _ in got] == [False] * 5 + [True], "only that one may go on", got
    r.sql("create table t.c as select jsonb_build_object('jobId', j.id, 'attempt', 6, 'kind', 'add', 'parentRev', 0, 'parentSha', repeat('0', 64), 'mapVersion', 1, 'request', j.request) as c from private.jobs j\n--\n"
          "create table t.v as select t.verdict(c) as v from t.c\n--\nselect t.check(t.m(), c, v) from t.c, t.v")
    got = r.at_once([["select t.publish(t.m(), c, v) ->> 'rev' from t.c, t.v"]] * 6)
    yield all(x == (True, "1") for x in got), "six times publish, one answer", got
    yield r.sql("select head_rev || ' ' || (select count(*) from private.copies) || ' ' || (select count(*) from private.records) from private.shops") == "1 2 4", "one revision, one record"


def many_wait_one_is_active(r):
    r.sql("select t.add(t.a(), t.id(i), 'NAME ' || i) from generate_series(1, 24) i; insert into t.now_machine select t.boot((t.a()).id)")
    step = ("do $$ declare m t.machine := t.m(); c jsonb := t.claim(m); begin if c is not null then "
            "perform public.give_up(m.shop, m.fence, m.secret, m.runner, (c ->> 'jobId')::uuid, (c ->> 'attempt')::integer, 'refused', 'no'); end if; end $$")
    alone = "select t.claim(t.m()) is not null"
    got = r.at_once([[step] * 6, [alone] * 4, [step] * 6, [alone] * 4, [step] * 6, [step] * 6, [step] * 6])
    yield all(ok for ok, _ in got), "nobody stumbles over anybody", got
    yield r.sql("select count(*) from (select started_at < lag(ended_at) over (order by started_at) as over_lap from private.attempts) x where over_lap") == "0", "no two tries at the same time"
    yield r.sql("select bool_and(o) from (select a.started_at >= lag(a.started_at) over (order by j.seq, a.attempt) as o from private.attempts a join private.jobs j on j.id = a.job_id) x") == "t", "and in the order of the line"
    yield r.sql("select count(*) from private.jobs where state in ('typing', 'checking')") in ("0", "1"), "at most one is active"
    yield r.sql("select count(*) = max(event_no) and count(*) = max(s.last_event) from private.state_events e join private.shops s on s.id = e.shop_id") == "t", "the events have no gap"


def same_entry_sent_twice_at_once_is_one_job(r):
    got = r.at_once([["select t.add(t.a(), t.id(1), 'ONE') ->> 'stateVersion'"]] * 8)
    yield all(x == (True, "1") for x in got), "eight times the same answer", got
    yield r.sql("select count(*) from private.jobs") == "1", "one job"
    got = r.at_once([["select t.add(t.a(), t.id(2), 'A')"], ["select t.add(t.a(), t.id(2), 'B')"]])
    yield sorted(ok for ok, _ in got) == [False, True] and any("PT409" in x for _, x in got), "one number with two bodies: the first one wins", got


def one_of_many_callers_starts_the_machine(r):
    got = r.at_once([[f"select public.reserve_machine((t.a()).id, repeat('{n}', 64), t.gate()) ->> 'mustStart'"] for n in range(8)])
    yield sorted(x for _, x in got) == ["false"] * 7 + ["true"], "one is told to start it", got
    yield r.sql("select count(*) || ' ' || max(fence) from private.machines") == "1 1", "one reservation"


def last_place_for_a_guest_goes_to_one(r):
    r.sql("update private.settings set opens_for_everyone = 2")
    got = r.at_once([["select public.open_guest_shop() ->> 'endsAt'"]] * 6)
    yield sum(ok for ok, _ in got) == 1 and all("PT429" in x for ok, x in got if not ok), "one place was left", got


TESTS = [two_claims_one_winner, many_wait_one_is_active, same_entry_sent_twice_at_once_is_one_job, one_of_many_callers_starts_the_machine, last_place_for_a_guest_goes_to_one]


def run(pg, base="base"):
    """The same shape as a case file: (file, {test: passed}, all passed, why not)."""
    names, why = {}, []
    for n, test in enumerate(TESTS):
        try:
            bad = [f"    {test.__name__}: {x[1]}: {str(x[2:])[:700]}" for x in test(Race(pg, f"{base}_race_{n}", base)) if not x[0]]
        except SystemExit as e:
            bad = [f"    {test.__name__}: {str(e)[-700:]}"]
        names[test.__name__] = not bad
        why += [f"not ok - races.{test.__name__}", *bad] if bad else []
    return "races.py", names, not why, "\n".join(why)

"""Test 2c: kill the machine at each point of a save, let a new one finish, and count lost and doubled records.

  python3 plug.py --program <folder of SCCV> --out <new folder>            all rounds, then the two other parts
  python3 plug.py ... --points typing,after-publish --rounds 2             a few rounds
  python3 plug.py ... --only extra  (or: broken)                           only one of the two other parts
"""
import argparse, collections, concurrent.futures, hashlib, json, os, pathlib, random, re, secrets, statistics, subprocess, sys, threading, time, uuid
import verify
from pg import NAME, Pg, Refused
from shared import read_shared, write_shared

HERE = pathlib.Path(__file__).resolve().parent
NET, IMAGE = "plug-net", "plug-runner:1"
# Each point, and the state the database must show at that moment. It proves that the kill landed there.
POINTS = {"after-load": "waiting", "after-claim": "typing", "typing": "typing", "after-save-key": "typing", "after-leave": "checking",
          "after-freeze": "checking", "reopening": "checking", "after-upload": "checking", "after-checker": "checking",
          "after-publish": "saved", "after-reply": "saved"}
# Two more. At `random` the runner does not stop anywhere: the kill comes 0 to 5 seconds after the book was loaded.
EXTRA = {"mid-upload": "checking", "random": None}
SHARED = {"store": "", "asks": "", "phone": "", "signal": ":ro"}  # what a container sees of its round
KEYS = [1, 12, 23, 34, 45, 56, 67, 78, 89, 101]  # after which key of the form the kill comes. A form takes a few more than 101
FIRST = ["ANA", "BRUNO", "CARLA", "DIEGO", "ELISA", "FABIO", "GILDA", "HEITOR", "IRENE", "JORGE"]
LAST = ["ALFA", "BRISA", "COBRE", "DUNA", "ESTRELA", "FAROL", "GAIVOTA", "HORTA", "ILHA", "JANELA", "LARANJA", "MARE", "NUVEM"]


def sh(*a, **k):
    return subprocess.run(a, check=True, capture_output=True, text=True, **k).stdout.strip()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def values(number, who):
    """An invented customer. The word SAMPLE and the number make each name unique."""
    n = number * 2 + (who == "B")
    assert n < 1000, "the invented numbers have room for 500 rounds"
    return {"name": f"SAMPLE {number:03d}{who} {FIRST[n % 10]} {LAST[n % 13]}", "address": f"{n + 1} RUA DO EXEMPLO", "city": "CAMPINAS",
            "postcode": f"{13010000 + n}", "state": ["SP", "RJ", "MG", "BA"][n % 4], "phone": f"(0019)555-{100 + n:04d}",
            "rg": f"111.222.{n:03d}-4", "cic": f"111222{n:05d}-000", "birthday": f"19{60 + n % 30}0314", "since": "19941230", "plan": "N"}


class Lab:
    """The private network, the database and the first book. Everything it starts has a name that begins with plug-."""

    def __init__(self, program, out):
        self.program, self.out, self.lock = pathlib.Path(program).resolve(), pathlib.Path(out).resolve(), threading.Lock()
        self.low, self.low_seconds = 100, 0.0
        self.root, self.password = None, {r: secrets.token_hex(16) for r in ("postgres", "machine", "checker")}

    def __enter__(self):
        if sh("docker", "ps", "-aq", "--filter", "name=^plug-") or sh("docker", "network", "ls", "-q", "--filter", f"name=^{NET}$"):
            raise SystemExit("another run of this test is using Docker, or one was cut short: look for names that begin with plug-")
        try:
            return self.start()
        except BaseException:
            self.__exit__()
            raise

    def start(self):
        self.out.mkdir(parents=True)  # a new folder each time, so an old result can never pass for a new one
        sh("docker", "network", "create", "--internal", NET)
        sh("docker", "run", "-d", "--rm", "--name", NAME, "--network", NET, "--tmpfs", "/var/lib/postgresql/data", "-e", "POSTGRES_PASSWORD",
           "postgres:17", env={**os.environ, "POSTGRES_PASSWORD": self.password["postgres"]})
        for _ in range(150):  # over TCP, because the first start of the image answers only on its own socket
            if subprocess.run(["docker", "exec", NAME, "pg_isready", "-q", "-h", "127.0.0.1"], capture_output=True).returncode == 0:
                break
            time.sleep(0.2)
        else:
            raise SystemExit("Postgres did not start")
        self.root = Pg("postgres")
        for role in ("machine", "checker"):
            self.root.run(f"create role {role} login password '{self.password[role]}'")
        self.root.run("create database plug_rules")
        self.load("plug_rules", HERE / "schema.sql")
        return self

    def __exit__(self, *_):
        if self.root:
            self.root.close()
        names = sh("docker", "ps", "-a", "--format", "{{.Names}}", "--filter", "name=^plug-").split()
        if names:
            subprocess.run(["docker", "rm", "-f", *names], capture_output=True)
        subprocess.run(["docker", "network", "rm", NET], capture_output=True)

    def load(self, database, path):
        sh("docker", "exec", "-i", NAME, "psql", "-X", "-q", "-1", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database, input=path.read_text())

    def container(self, name, round_dir, network, *command, env=None):
        """Not root, no rights, no internet, its own disk in memory, a time limit. The program folder is read only.

        It sees the shared folders of its round and never the round folder itself: our logs and results are in there.
        """
        env, shared = env or {}, [d for d in SHARED if (round_dir / d).is_dir()]
        return ["docker", "run", "--rm", "--name", name, "--platform", "linux/amd64", "--network", network, "--cap-drop", "ALL",
                "--security-opt", "no-new-privileges", "--read-only", "--tmpfs", "/tmp:size=64m,uid=1000", "--memory", "512m", "--pids-limit", "64",
                *[x for k in env for x in ("-e", k)], "-v", f"{HERE}:/code:ro", "-v", f"{self.program}:/program:ro",
                *[x for d in shared for x in ("-v", f"{round_dir / d}:/round/{d}{SHARED[d]}")],
                IMAGE, "timeout", "-k", "3", "90", "python3", "-B", "/code/runner.py", *command]

    def first_book(self):
        folder = self.out / "base"
        (folder / "store").mkdir(parents=True)
        print("first book:", json.loads(sh(*self.container("plug-base", folder, "none", "--base")))["sha"])
        self.book = read_shared(folder / "store/first.book")

    def wait_for_room(self):
        """Never start another emulator while the Mac is short of memory."""
        while True:
            free = int(re.search(r"free percentage: (\d+)%", sh("memory_pressure"))[1])
            self.low = min(self.low, free)
            if free >= 30:
                return
            self.low_seconds += 2
            time.sleep(2)


class Round:
    """One shop with two sales in the line. The first machine dies at `point` while it holds sale A.

    `kind` is plug, or woken (the first machine only froze and comes back during the takeover), or damaged (its checked copy
    is cut in half before the takeover), or the name of a broken rule.
    """

    def __init__(self, lab, number, point, n, kind="plug"):
        self.lab, self.number, self.point, self.n, self.kind = lab, number, point, n, kind
        self.woken, self.broken = kind == "woken", kind if kind not in ("plug", "woken", "damaged") else None
        self.tag = f"{kind}-{number:03d}-{point}"
        self.db, self.dir = "r_" + re.sub(r"\W", "_", self.tag), lab.out / self.tag
        self.host = self.dir / "host"  # logs and the result. Never mounted into a container
        self.shop, self.jobs, self.problems, self.machines = str(uuid.uuid4()), {}, [], []

    def need(self, ok, why):
        if not ok:
            self.problems.append(why)
        return ok

    def machine(self, **more):
        secret, fence = secrets.token_hex(16), None
        seat = self.admin.one(f"select reserve_machine('{self.shop}', '\\x{hashlib.sha256(secret.encode()).hexdigest()}')")
        self.need(seat["mustStart"], "a second machine was told to use the first one")
        fence = seat["fence"]
        env = {"SHOP": self.shop, "FENCE": str(fence), "MACHINE_SECRET": secret, "PGHOST": NAME, "PGUSER": "machine", "PGDATABASE": self.db,
               "PGPASSWORD": self.lab.password["machine"], **more, **({"TWO_STEPS": "1"} if self.broken in ("head-first", "state-first") else {})}
        name = f"plug-{self.db}-{fence}"
        run = subprocess.Popen(self.lab.container(name, self.dir, NET, env=env), env={**os.environ, **env}, stdout=subprocess.PIPE,
                               stderr=open(self.host / f"machine-{fence}.err", "w"), text=True)
        self.machines.append({"name": name, "fence": fence, "secret": secret, "reservation": seat["reservation"], "run": run, "said": []})
        return self.machines[-1]

    def listen(self, m, until=None):
        for line in m["run"].stdout:
            with open(self.host / f"machine-{m['fence']}.log", "a") as f:
                f.write(line)
            m["said"].append(json.loads(line))
            if m["said"][-1]["say"] == until:
                return m["said"][-1]
        return None

    def job(self, who):
        return self.admin.one(f"select to_jsonb(j) from jobs j where id = '{self.jobs[who]['id']}'")

    def everything(self):
        tables = "shops machines jobs attempts copies copy_jobs checks state_events".split()
        return [self.admin.run(f"select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]') from {t} t")[0] for t in tables]

    def stored(self):
        return {p.name: sha(read_shared(p)) for p in (self.dir / "store").glob("[!.]*")}

    def late(self, when):
        """The dead machine comes back with its old fence and tries every function it has."""
        m, a = self.machines[0], self.jobs["A"]["id"]
        key, sent = (self.shop, m["fence"], m["secret"]), next((s["publish"] for s in m["said"] if "publish" in s), None)
        calls = [("read_head", *key, a), ("claim_next", *key), ("machine_ready", *key, 0, sha(self.lab.book)), ("start_checking", *key, a, 1),
                 ("publish", *key, *(sent or [a, 1, 0, "0" * 64, {}])), ("give_up", *key, a, 1, "unsure", "late"),
                 ("report_failure", *key, a, 1, "machine", "late")]
        for session, name, *args in [*[(self.as_machine, *c) for c in calls], (self.as_checker, "write_check", self.shop, a, m["fence"], 1, {"parentRev": 0})]:
            try:
                session.call(name, *args)
                self.problems.append(f"{when}: {name} with the old fence was accepted")
            except Refused as e:
                if self.need(str(e) == "old fence", f"{when}: {name} with the old fence was refused for another reason: {e}"):
                    self.refused += 1
        self.need(self.admin.call("machine_lost", m["reservation"]) == {"counted": False}, f"{when}: the same loss was counted twice")

    def run(self):
        for part in (*SHARED, "host"):
            (self.dir / part).mkdir(parents=True)
        with self.lab.lock:
            self.lab.root.run(f"create database {self.db} template plug_rules")
        if self.broken:
            self.lab.load(self.db, HERE / f"breaks/{self.broken}.sql")
        self.admin, self.as_machine, self.as_checker, self.refused = Pg(self.db), Pg(self.db, "machine"), Pg(self.db, "checker"), 0
        eyes = None
        try:
            (self.dir / "store/first.book").write_bytes(self.lab.book)
            self.admin.run(f"insert into shops (id) values ('{self.shop}')")
            self.admin.run(f"insert into copies (shop_id, rev, sha, object) values ('{self.shop}', 0, '{sha(self.lab.book)}', 'first.book')")
            for who in "AB":
                number = str(uuid.uuid4())
                self.jobs[who] = {"id": number, "deviceId": str(uuid.uuid4()), "shopId": self.shop, "place": "cloud", "placeVersion": 1, "kind": "add",
                                  "formId": "customer", "formVersion": 1, "values": values(self.number, who)}
                self.admin.call("add_job", self.shop, number, self.jobs[who])
            eyes = subprocess.Popen([sys.executable, "-B", HERE / "checker.py", self.db, self.dir, self.shop], stdout=open(self.host / "checker.log", "w"),
                                    stderr=subprocess.STDOUT)
            result = self.plug()
        finally:
            for m in self.machines:
                if m["run"].poll() is None:
                    subprocess.run(["docker", "kill", m["name"]], capture_output=True)
                    m["run"].wait(20)
            if eyes:
                eyes.terminate()
                eyes.wait(5)
            for s in (self.admin, self.as_machine, self.as_checker):
                s.close()
            with self.lab.lock:
                self.lab.root.run(f"drop database {self.db} with (force)")
        (self.host / "result.json").write_text(json.dumps(result, indent=1))
        return result

    def plug(self):
        a, b = self.jobs["A"], self.jobs["B"]
        first = self.machine(KILL_AT=self.point, KILL_KEY=str(KEYS[self.n % 10] if self.point == "typing" else 0), **({"WAKE": "1"} if self.woken else {}))
        at = self.listen(first, "loaded" if self.point == "random" else "at")
        if not at:
            raise SystemExit(f"{self.tag}: the point was never reached: {first['said'][-3:]}")
        if self.point == "after-publish":  # the call is on its way and nobody listens. Let the database finish it
            for _ in range(100):
                if self.job("A")["state"] == "saved" or self.broken:
                    break
                time.sleep(0.01)
        if self.point == "random":
            at["after_s"] = round(random.Random(self.number).uniform(0, 5), 2)
            time.sleep(at["after_s"])
        # ---- the plug ----
        sh("docker", "pause" if self.woken else "kill", first["name"])
        self.need(self.woken or first["run"].wait(20) == 137, "the machine did not die from the kill")
        dead = self.admin.one("select to_jsonb(extract(epoch from clock_timestamp()))")
        state, stored = self.job("A")["state"], self.stored()
        parts = [p.name for p in (self.dir / "store").glob(".partial-*")]
        checks = self.admin.one("select to_jsonb(count(*)) from checks where ok")
        reached = {**POINTS, **EXTRA}[self.point]
        if self.point == "random":
            self.listen(first)
        elif not self.broken:
            self.need(state == reached, f"at the kill the job was {state} and not {reached}")
            self.need(len(stored) - 1 == (self.point in ("after-upload", "after-checker", "after-publish", "after-reply")), f"{len(stored) - 1} copies at the kill")
            self.need(checks == (self.point in ("after-checker", "after-publish", "after-reply")), f"{checks} checks at the kill")
            self.need(len(parts) == (self.point == "mid-upload"), f"{len(parts)} partial uploads at the kill")
        if self.kind == "damaged":
            copy = next(p for p in (self.dir / "store").glob("*.book") if p.name != "first.book")
            raw = read_shared(copy)
            write_shared(copy, raw[: len(raw) // 2])
            del stored[copy.name]
        # The phone got no answer and sends the same tap again, while no machine runs.
        self.need(self.admin.call("add_job", self.shop, a["id"], a)["state"] == state, "the same tap did not get the job as it is")
        open_tries = self.admin.one("select to_jsonb(count(*)) from attempts where outcome is null")
        self.need(self.admin.call("machine_lost", first["reservation"]) == {"counted": open_tries == 1}, "the loss was counted wrongly")
        # ---- a new machine ----
        second = self.machine()
        claimed = self.listen(second, "claimed")
        if claimed:
            self.late("during the takeover")
        if self.woken:
            (self.dir / "signal/go").touch()
            sh("docker", "unpause", first["name"])
            self.listen(first)
            self.need(first["run"].wait(20) == 1 and "old fence" in (self.host / "machine-1.err").read_text(), "the woken machine was not stopped by its old fence")
            self.need(second["run"].poll() is None, "the woken machine came back only after the end")
        self.listen(second)
        self.need(second["run"].wait(20) == 0 and second["said"][-1]["say"] == "line empty", f"the second machine did not finish: {second['said'][-1:]}")
        before = self.everything()
        self.late("after the end")
        self.need(self.admin.call("add_job", self.shop, a["id"], a)["state"] == self.job("A")["state"], "a late tap changed the job")
        self.need(self.everything() == before, "a late call changed the database")
        return self.count(at, dead, claimed, stored, state)

    def count(self, at, dead, claimed, stored, state):
        """The verdict. Only the stored head book and the database tables speak here."""
        shop = self.admin.one(f"select to_jsonb(s) from shops s where id = '{self.shop}'")
        copies = self.admin.one("select jsonb_agg(to_jsonb(c) order by rev) from copies c")
        head = verify.read_copy(read_shared(self.dir / "store" / copies[-1]["object"]), copies[-1]["sha"])
        first = verify.read_copy(read_shared(self.dir / "store/first.book"), sha(self.lab.book))
        times, problems = verify.look(first, head, {j["id"]: j["values"] for j in self.jobs.values()})
        self.problems += problems
        lost = doubled = 0
        for who, job in self.jobs.items():
            row, n = self.job(who), times[job["id"]]
            lost, doubled = lost + (n == 0), doubled + max(0, n - 1)
            self.need((row["state"] == "saved") == (n == 1), f"sale {who} is {row['state']} and stands {n} times in the book")
            self.need(row["request"] == job, f"the request of sale {who} changed")
            if row["receipt"]:
                run = subprocess.run([HERE / "check/target/release/check", "receipt"], input=json.dumps(row["receipt"]), capture_output=True, text=True)
                self.need(json.loads(run.stdout)["ok"], f"the receipt of sale {who} breaks the contract: {run.stdout.strip()}")
                self.need(row["receipt"]["found"] == job["values"], f"the receipt of sale {who} shows something else")
        if not self.broken:
            self.need([c["rev"] for c in copies] == [0, 1, 2] == [0, *[c["parent_rev"] + 1 for c in copies[1:]]] and shop["head_rev"] == 2, "the chain of copies is wrong")
            listed = self.admin.one("select jsonb_agg(job_id order by rev, job_id) from copy_jobs")
            self.need(listed == [self.jobs["A"]["id"], *sorted(j["id"] for j in self.jobs.values())], "the lists of saved jobs are wrong")
            self.need(self.admin.one("select jsonb_agg(n) from (select count(*) n from attempts where outcome = 'published' group by job_id) x") == [1, 1], "a job was published more than once")
        now = self.stored()
        self.need(all(now.get(k) == v for k, v in stored.items()), "a stored copy changed after it was written")
        saved = self.admin.one(f"select to_jsonb(extract(epoch from at)) from state_events where job_id = '{self.jobs['A']['id']}' and state = 'saved'")
        ready = self.admin.one("select to_jsonb(extract(epoch from ready_at)) from machines where fence = 2")
        last = next((s for s in reversed(self.machines[1]["said"]) if s["say"] == "claimed" and s["job"] == self.jobs["A"]["id"]), None)
        how = "finished from the checked copy" if last and last["check"] else "typed again from the head" if last and last["attempt"] > 1 else \
            "typed for the first time" if last else "went on with the next sale" if claimed else "nothing was left to do"
        if self.kind == "damaged":
            ends = self.admin.one(f"select jsonb_agg(outcome order by attempt) from attempts where job_id = '{self.jobs['A']['id']}'")
            self.need(ends == ["machine_lost", "machine_failed", "published"], f"the damaged copy was not dropped: {ends}")
        return {"round": self.number, "kind": self.kind, "point": self.point, "key": at.get("key"), "after_s": at.get("after_s"), "state": state, "lost": lost, "doubled": doubled, "problems": self.problems,
                "late_refused": self.refused, "how": how, "ready_s": round(ready - dead, 2) if ready else None,
                "saved_s": round(saved - dead, 2) if saved and saved > dead else None,
                "attempts": self.admin.one("select jsonb_agg(jsonb_build_array(fence, attempt, outcome) order by started_at) from attempts")}


def run_all(lab, plan, workers):
    results = []

    def one(item):
        lab.wait_for_room()
        began, shop = time.time(), Round(lab, *item)
        try:
            r = shop.run()
        except (Exception, SystemExit) as e:  # no verdict is not a good verdict
            r = {"round": shop.number, "kind": shop.kind, "point": shop.point, "lost": 0, "doubled": 0, "late_refused": 0, "how": "no verdict",
                 "problems": [*shop.problems, f"the round broke: {e!r}"[:600]]}
        r["seconds"] = round(time.time() - began, 1)
        print(f"{r['round']:03d} {r['kind']:12s}{r['point']:15s} lost {r['lost']} doubled {r['doubled']} {r['seconds']:5.1f} s  {r.get('how', '')}  {'; '.join(r['problems'])}", flush=True)
        return r

    with concurrent.futures.ThreadPoolExecutor(workers) as pool:
        results = list(pool.map(one, plan))
    with open(lab.out / "results.jsonl", "a") as f:
        f.writelines(json.dumps(r) + "\n" for r in results)
    return results


def table(results):
    print(f"\n{'point':16s} rounds lost doubled wrong  ready after (median, worst)  sale A saved after")
    for point in {**POINTS, **EXTRA}:
        rs = [r for r in results if r["point"] == point]
        if rs:
            ready, saved = [[r[k] for r in rs if r.get(k) is not None] for k in ("ready_s", "saved_s")]
            show = [f"{statistics.median(x):.1f} s, {max(x):.1f} s" if x else "-" for x in (ready, saved)]
            print(f"{point:16s} {len(rs):6d} {sum(r['lost'] for r in rs):4d} {sum(r['doubled'] for r in rs):7d} {sum(bool(r['problems']) for r in rs):5d}  {show[0]:28s} {show[1]}")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--program", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--points", default=",".join([*POINTS, *EXTRA]))
    p.add_argument("--rounds", type=int, default=10)
    p.add_argument("--workers", type=int, default=4, choices=(1, 2, 3, 4))
    p.add_argument("--only", choices=("plug", "extra", "broken"))
    a = p.parse_args()
    began, bad = time.time(), 0
    with Lab(a.program, a.out) as lab:
        lab.first_book()
        if a.only in (None, "plug"):
            # Ordered by round and not by point, so that a short run already touches every point.
            points = a.points.split(",")
            plan = [(i * len(points) + k, point, i) for i in range(a.rounds) for k, point in enumerate(points)]
            results = run_all(lab, plan, a.workers)
            table(results)
            good = [r for r in results if not r["problems"]]
            asked = [r for r in results if r["point"] in POINTS]
            print(f"\n{len(asked)} rounds at the {len(set(r['point'] for r in asked))} points: lost {sum(r['lost'] for r in asked)}, doubled {sum(r['doubled'] for r in asked)}. "
                  f"All {len(results)} rounds: {len(good)} without any problem, {sum(r['late_refused'] for r in results)} late calls refused.")
            print("What the second machine did:", dict(collections.Counter(r.get("how") for r in results)))
            bad += len(results) - len(good)
        if a.only in (None, "extra"):
            print("\nwoken: the first machine only froze, wakes up while the second one works and goes on where it stopped.\n"
                  "damaged: the checked copy of the first machine is cut in half before the second one comes.")
            plan = [(140 + k, point, k, "woken") for k, point in enumerate(3 * ["typing", "mid-upload", "after-checker"])]
            plan += [(150 + k, "after-checker", k, "damaged") for k in range(3)]
            results = run_all(lab, plan, min(a.workers, 2))  # a woken round has two emulators
            for kind in ("woken", "damaged"):
                rs = [r for r in results if r["kind"] == kind]
                print(f"{kind}: {len(rs)} rounds, lost {sum(r['lost'] for r in rs)}, doubled {sum(r['doubled'] for r in rs)}, {sum(not r['problems'] for r in rs)} without any problem.")
                bad += sum(bool(r["problems"]) for r in rs)
        if a.only in (None, "broken"):
            print("\nNow with one rule broken. Each of these must be caught.")
            want = {"head-first": "doubled", "state-first": "lost", "no-fence": "problems"}
            plan = [(200 + 10 * k + i, "after-checker" if name == "no-fence" else "after-publish", i, name) for k, name in enumerate(want) for i in range(3)]
            results = run_all(lab, plan, a.workers)
            for name in want:
                rs = [r for r in results if r["kind"] == name]
                caught = sum(bool(r[want[name]]) and not any("round broke" in x for x in r["problems"]) for r in rs)
                print(f"{name}: caught as {want[name]} in {caught} of {len(rs)} rounds")
                bad += caught != len(rs)
        print(f"\n{time.time() - began:.0f} s in all. Lowest free memory seen {lab.low} %, waited {lab.low_seconds:.0f} s for memory.")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()

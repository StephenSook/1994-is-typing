-- The line: who gets the next job, who keeps it, and what happens when a machine dies.
set search_path = tap, public;

create function cases.setup() returns void language sql as $$ select t.program(); select t.keys() $$;

create function cases.order_is_kept() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  n integer;
begin
  perform t.add(a, t.id(30 - i), 'NAME ' || i) from generate_series(1, 5) i;
  for n in 1..5 loop
    return next is(t.save(m) ->> 'jobId', t.id(30 - n)::text, 'number ' || n || ' in the order of the taps');
  end loop;
  return next is(t.claim(m), null, 'and then nothing');
end $$;

create function cases.checking_job_blocks_second_claim() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO');
  c := t.claim(m);
  perform t.checking(m, c);
  return next is(t.claim(m) ->> 'jobId', t.id(1)::text, 'the runner gets the same job back');
  return next is(t.state(a.id, t.id(2)), 'waiting', 'the second one waits');
  return next throws_ok(format('update private.jobs set state = ''typing'' where id = %L', t.id(2)), '23505', null, 'and the table itself allows one');
end $$;

create function cases.runner_restart_takes_its_job_back() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  d jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m);
  return next is(t.claim(m), c, 'asked again by the same runner: the same try, and nothing new');
  m := t.again(m);
  d := t.claim(m);
  return next is(array[d ->> 'jobId', d ->> 'attempt', d ->> 'state'], array[t.id(1)::text, '2', 'typing'], 'the same job, a new try');
  return next throws_ok(format('select t.checking(%L::t.machine, %L)', m, c), 'PT409', null, 'the first try is over');
  m.runner := 1;
  return next throws_ok(format('select t.claim(%L::t.machine)', m), 'PT403', null, 'the old runner is not heard any more');
  return next throws_ok(format('select t.ready(%L::t.machine)', m), 'PT403', null, 'also when its "ready" comes late');
  m.runner := 3;
  return next throws_ok(format('select t.claim(%L::t.machine)', m), 'PT403', null, 'and a new one says "ready" first');
  m.runner := 2;
  return next is((select array_agg(x.outcome order by x.attempt) from private.attempts x), array['taken_over', null], 'which is no loss');
  return next is((select array_agg(x.runner order by x.attempt) from private.attempts x), array[1, 2], 'and each try has its runner');
  return next is((select j.interruptions from private.jobs j), 0, 'and is not counted');
  update private.settings set tries_in_all = 3;
  m := t.again(m);
  perform t.claim(m);
  m := t.again(m);
  return next is(t.claim(m), null, 'a runner that falls over each time');
  return next is((select j.state || ' ' || j.reason from private.jobs j), 'set_aside tried_too_often', 'does not do so for ever');
end $$;

create function cases.a_try_given_back_counts_too() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
begin
  update private.settings set tries_in_all = 3;
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO');
  perform t.claim(m);
  m := t.again(m);
  perform t.claim(m);
  m := t.again(m);
  c := t.claim(m);
  perform public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), (c ->> 'attempt')::integer, 'job');
  return next is(t.state(a.id, t.id(1)), 'waiting', 'a first failure, on the last try');
  return next is(t.claim(m) ->> 'jobId', t.id(2)::text, 'no try is left, so the next entry goes in');
  return next is((select j.state || ' ' || j.reason || ' ' || j.attempt from private.jobs j where j.id = t.id(1)), 'set_aside tried_too_often 3', 'and this one is put aside');
end $$;

create function cases.new_fence_takes_over_old_job() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  n t.machine;
  c jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO');
  perform t.claim(m), t.lose(m);
  return next is(t.state(a.id, t.id(1)), 'typing', 'the job keeps the line');
  n := t.boot(a.id);
  c := t.claim(n);
  return next is(array[c ->> 'jobId', c ->> 'attempt', c ->> 'state', n.fence::text], array[t.id(1)::text, '2', 'typing', '2'], 'the new machine gets it first, from the start');
  return next is(c -> 'takeOver', null, 'there was no check to take over');
  return next throws_ok(format('select t.claim(%L::t.machine)', m), 'PT403', null, 'the old machine is not heard any more');
end $$;

create function cases.old_fence_cannot_publish() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  n t.machine;
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c), t.check(m, c, v), t.lose(m);
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v), 'PT403', null, 'stopped, though its number is still the newest');
  n := t.boot(a.id);
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v), 'PT403', null, 'an old number');
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', (n.shop, n.fence, repeat('a', 64), n.reservation, 1)::t.machine, c, v), 'PT403', null, 'the new number with a wrong secret');
  return next is(t.head(a.id), 0, 'the book did not move');
end $$;

create function cases.takeover_finishes_a_good_check() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  n t.machine;
  c jsonb; d jsonb; v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c), t.check(m, c, v), t.lose(m);
  n := t.boot(a.id);
  d := t.claim(n);
  return next is(d ->> 'state', 'checking', 'nothing is typed again');
  return next is(array[d #>> '{takeOver,sha}', d #>> '{takeOver,object}', d #>> '{takeOver,objectVersion}'], array[v ->> 'sha', v ->> 'object', 'v1'], 'the stored copy, by its own name');
  return next is(d #> '{takeOver,evidence}', v -> 'evidence', 'and what the old screen showed');
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', n, d, v), 'PT409', null, 'but the check of the old try is not enough');
  perform t.check(n, d, v);
  return next is(t.publish(n, d, v) ->> 'state', 'saved', 'checked again under the new try, it is saved');
  return next is(t.head(a.id), 1, 'once');
end $$;

create function cases.third_try_is_set_aside() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  r jsonb;
begin
  perform t.add(a, t.id(1), 'BAD'), t.add(a, t.id(2), 'GOOD');
  c := t.claim(m);
  r := public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), 1, 'job', 'hung');
  return next is(array[r ->> 'state', r ->> 'reason'], array['waiting', 'hung'], 'one more try');
  return next is(public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), 1, 'job', 'hung'), r, 'the same report again counts once');
  c := t.claim(m);
  return next is(c ->> 'jobId', t.id(1)::text, 'it is still the first in the line');
  r := public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), 2, 'job', 'hung');
  return next is(array[r ->> 'state', r ->> 'reason'], array['set_aside', 'program_stopped_twice'], 'there is no third try');
  return next is(t.claim(m) ->> 'jobId', t.id(2)::text, 'and the next one is not kept waiting');
end $$;

create function cases.third_claim_types_nothing_and_next_job_saves() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine;
  c jsonb;
  r jsonb;
  i integer;
begin
  perform t.add(a, t.id(1), 'UNLUCKY'), t.add(a, t.id(2), 'GOOD');
  for i in 1..3 loop
    m := t.boot(a.id);
    c := t.claim(m);
    return next is(c ->> 'jobId', t.id(1)::text, 'machine ' || i || ' takes it');
    perform t.checking(m, c), t.check(m, c, t.verdict(c));
    r := t.lose(m);
  end loop;
  return next is(r, jsonb_build_object('counted', true, 'alarm', true, 'jobId', t.id(1), 'jobState', 'set_aside'), 'the third loss, also with a good check, and we hear of it');
  m := t.boot(a.id);
  return next is(t.save(m) ->> 'jobId', t.id(2)::text, 'the next one is saved');
  return next is(t.head(a.id), 1, 'and it is the only one in the book');
end $$;

create function cases.machine_loss_is_not_a_bad_entry() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine;
  i integer;
begin
  perform t.add(a, t.id(1), 'UNLUCKY');
  for i in 1..2 loop
    m := t.boot(a.id);
    perform t.claim(m), t.lose(m);
  end loop;
  m := t.boot(a.id);
  perform t.claim(m), public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), 3, 'job', 'hung');
  return next is((select array[j.interruptions, j.job_failures] from private.jobs j), array[0, 1], 'a try that ended in another way sets the losses back');
  perform t.claim(m), public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), 4, 'machine'), t.claim(m), public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), 5, 'machine');
  return next is((select j.state from private.jobs j), 'waiting', 'two losses more');
  perform t.claim(m), public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), 6, 'machine');
  return next is((select j.state || ' ' || j.reason from private.jobs j), 'set_aside machine_stopped_3_times', 'the reason says that it was us');
end $$;

create function cases.lost_report_reply_counts_once() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.claim(m);
  return next is(t.lose(m) -> 'counted', 'true', 'counted');
  return next is(t.lose(m) -> 'counted', 'false', 'asked again: not counted');
  return next is((select j.interruptions from private.jobs j), 1, 'one loss');
end $$;

create function cases.late_report_after_takeover_is_ignored() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.claim(m);
  m := t.again(m);
  perform t.claim(m);
  return next is(public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), 1, 'machine') ->> 'state', 'typing', 'the job as it is now');
  return next is((select array[j.interruptions, j.attempt] from private.jobs j), array[0, 2], 'and nothing is counted');
  return next throws_ok(format('select public.report_failure(%L, %s, %L, %s, %L, 9, ''machine'')', m.shop, m.fence, m.secret, m.runner, t.id(1)), 'PT409', null, 'a try that never was');
  return next throws_ok(format('select public.report_failure(%L, %s, %L, %s, %L, null, ''machine'')', m.shop, m.fence, m.secret, m.runner, t.id(1)), 'PT409', null, 'and no try at all');
end $$;

create function cases.machine_cannot_set_aside() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  w text;
begin
  perform t.add(a, t.id(1), 'ONE'), t.claim(m);
  foreach w in array array['set_aside', 'undone', 'dropped', 'waiting', 'typing', ''] loop
    return next throws_ok(format('select public.give_up(%L, %s, %L, %s, %L, 1, %L, ''x'')', m.shop, m.fence, m.secret, m.runner, t.id(1), w), 'PT422', null, 'not as "' || w || '"');
  end loop;
  return next is((select j.state from private.jobs j), 'typing', 'the job is where it was');
end $$;

create function cases.give_up_cannot_set_saved() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.until_checked(m);
  return next throws_ok(format('select public.give_up(%L, %s, %L, %s, %L, 1, ''saved'', ''x'')', m.shop, m.fence, m.secret, m.runner, t.id(1)), 'PT422', null, 'also with a good check');
  return next throws_ok(format('select public.give_up(%L, %s, %L, %s, %L, 1, null, ''x'')', m.shop, m.fence, m.secret, m.runner, t.id(1)), 'PT422', null, 'nor with nothing');
  return next is(t.head(a.id), 0, 'the book did not move');
end $$;

create function cases.refused_job_is_never_retyped() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  r jsonb;
  w text;
  i integer := 0;
begin
  foreach w in array array['refused', 'conflict', 'unsure'] loop
    i := i + 1;
    perform t.add(a, t.id(i), 'ONE'), t.claim(m);
    r := public.give_up(m.shop, m.fence, m.secret, m.runner, t.id(i), 1, w, 'CLIENTE JA EXISTE');
    return next is(array[r ->> 'state', r ->> 'reason'], array[w, 'CLIENTE JA EXISTE'], w || ', in the words of the old program');
    return next is(public.give_up(m.shop, m.fence, m.secret, m.runner, t.id(i), 1, w, 'again'), r, 'said twice, it is the same');
    return next is(t.add(a, t.id(i), 'ONE') ->> 'state', w, 'the phone sends it again and hears how it ended');
    return next is(t.claim(m), null, 'nobody types it again');
  end loop;
end $$;

create function cases.paused_line_claims_nothing() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO'), t.claim(m);
  m := t.again(m);
  update private.shops s set paused_reason = 'closed' where s.id = a.id;
  return next is(t.claim(m) ->> 'jobId', t.id(1)::text, 'work that has begun is finished');
  return next is(public.give_up(m.shop, m.fence, m.secret, m.runner, t.id(1), 2, 'refused', 'no') ->> 'state', 'refused', 'it ends');
  return next is(t.claim(m), null, 'and nothing new begins');
  update private.shops s set paused_reason = null where s.id = a.id;
  return next is(t.claim(m) ->> 'jobId', t.id(2)::text, 'until the line goes on');
end $$;

create function cases.ready_machine_is_told_to_look() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.reserve(a.id);
  r jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  return next is(t.ready(m) -> 'look', 'true', 'a job came in while it was starting');
  r := public.reserve_machine(a.id, repeat('b', 64), t.gate());
  return next is(array[r ->> 'state', r ->> 'mustStart', r ->> 'look'], array['ready', 'false', 'true'], 'a wake finds it ready and has to tell it');
  perform t.save(m);
  return next is(public.reserve_machine(a.id, repeat('b', 64), t.gate()) -> 'look', 'false', 'an empty line');
end $$;

create function cases.two_callers_one_machine() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.reserve(a.id);
  r jsonb := public.reserve_machine(a.id, repeat('b', 64), t.gate());
begin
  return next is(array[r ->> 'reservationId', r ->> 'mustStart', r ->> 'state'], array[m.reservation::text, 'false', 'reserved'], 'the second caller is told to wait');
  return next is(public.machine_started(m.reservation, 'vm-1', 'https://one.example', t.gate()) -> 'keep', 'true', 'it is starting');
  update private.machines x set reserved_at = now() - interval '91 seconds' where x.reservation_id = m.reservation;
  r := public.reserve_machine(a.id, repeat('b', 64), t.gate());
  return next is(array[r ->> 'fence', r ->> 'mustStart'], array['2', 'true'], 'one that never got ready is given up');
  return next throws_ok(format('select t.ready(%L::t.machine)', m), 'PT403', null, 'when it wakes up late, nobody listens');
  return next is(public.machine_started(m.reservation, 'vm-1', 'https://one.example', t.gate()) -> 'keep', 'false', 'and the Gatekeeper stops it');
end $$;

create function cases.machine_with_the_wrong_book_is_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.reserve(a.id);
  w text;
begin
  foreach w in array array['1, ''' || repeat('0', 64) || ''', 1', '0, ''' || repeat('1', 64) || ''', 1', '0, ''' || repeat('0', 64) || ''', 2', 'null, null, null'] loop
    return next throws_ok(format('select public.machine_ready(%L, %s, %L, %s, %L, %s)', m.shop, m.fence, m.secret, m.runner, m.reservation, w), 'PT409', null, w);
  end loop;
  return next throws_ok(format('select t.claim(%L::t.machine)', m), 'PT403', null, 'and it gets no job before it is ready');
end $$;

create function cases.visitor_cannot_register_a_machine() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  f record;
begin
  for f in select p.oid::regprocedure as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('reserve_machine', 'machine_started', 'machine_stopping', 'machine_lost', 'present_machine', 'check_job', 'write_check', 'machine_copy', 'open_work') loop
    return next ok(not has_function_privilege('anon', f.name, 'execute') and not has_function_privilege('authenticated', f.name, 'execute')
                   and has_function_privilege('service_role', f.name, 'execute'), f.name::text);
  end loop;
  return next throws_ok(format('select public.reserve_machine(%L, %L, %L)', a.id, repeat('b', 64), t.checker()), 'PT403', null, 'the checker has a key, and it opens another door');
  return next throws_ok(format('select public.write_check(%L, 1, %L, 1, ''{}'', %L)', a.id, t.id(1), t.gate()), 'PT403', null, 'and so has the Gatekeeper');
  return next throws_ok(format('select public.reserve_machine(%L, %L, null)', a.id, repeat('b', 64)), 'PT403', null, 'no key');
  return next throws_ok(format('select public.claim_next(%L, 1, %L, 1)', a.id, a.key), 'PT403', null, 'the key of a guest is not the secret of a machine');
  return next throws_ok(format('select public.claim_next(%L, 1, null, 1)', a.id), 'PT403', null, 'no secret');
end $$;

create function cases.guest_shop_that_is_over_publishes_nothing() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO');
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c), t.check(m, c, v);
  update private.shops s set ends_at = now() - interval '1 second' where s.id = a.id;
  return next is(t.publish(m, c, v) ->> 'state', 'unsure', 'this one had begun, so nobody says that nothing was typed');
  return next is(array[t.state(a.id, t.id(2)), t.head(a.id)::text], array['dropped', '0'], 'the other one never began, and the book stays');
  return next is(t.claim(m), null, 'nothing is left to do');
  return next throws_ok(format('select public.read_job(%L, %L)', t.id(1), a.key), 'PT404', null, 'for the phone the shop is over, which is not the same as "no such job"');
end $$;

create function cases.the_door_knows_who_may_see_the_screen() returns setof text language plpgsql as $$
declare
  shop uuid := t.real_shop('padaria');
begin
  perform t.sign_in('padaria-staff');
  return next is(public.may_open(shop) ->> 'sees', 'everything', 'nothing is hidden in this form');
  update private.forms f set form = jsonb_set(f.form, '{fields,0,hiddenFor}', '["staff"]');
  return next is(public.may_open(shop) ->> 'sees', 'no_screen', 'one hidden box hides the whole old screen');
  perform t.sign_in('padaria-owner');
  return next is(array[public.may_open(shop) ->> 'sees', public.may_open(shop) ->> 'role'], array['everything', 'owner'], 'not for the owner');
  perform t.sign_in('somebody');
  return next throws_ok(format('select public.may_open(%L)', shop), 'PT404', null, 'and a stranger sees no shop');
end $$;

-- The addresses of copies, and what the hourly sweep finds.
set search_path = tap, public;

create function cases.setup() returns void language sql as $$ select t.program(); select t.keys() $$;

create function t.copy(shop uuid, m t.machine, object text default null, new_sha text default null) returns jsonb language sql as $$
  select public.machine_copy(shop, m.fence, m.secret, m.runner, t.gate(), object, new_sha)
$$;

create function cases.machine_reaches_only_the_copies_of_its_shop() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  b t.shop := t.guest();
  m t.machine := t.boot(a.id);
  o t.machine := t.boot(b.id);
  v_own text;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m);
  select c.object into v_own from private.copies c where c.shop_id = a.id and c.rev = 1;
  return next is(t.copy(a.id, m, v_own), jsonb_build_object('object', v_own, 'objectVersion', 'v1'), 'its head, with the very version that was checked');
  return next is(t.copy(a.id, m, 'programs/sccv/start') ->> 'objectVersion', 'v0', 'the book it began with');
  return next throws_ok(format('select t.copy(%L, %L, %L)', b.id, o, v_own), 'PT422', null, 'not the copy of another shop');
  return next throws_ok(format('select t.copy(%L, %L, %L)', a.id, o, v_own), 'PT403', null, 'not as another machine');
  return next throws_ok(format('select t.copy(%L, %L)', a.id, m), 'PT422', null, 'not without a name');
  return next throws_ok(format('select public.machine_copy(%L, %s, %L, 1, %L, %L)', a.id, m.fence, m.secret, t.checker(), v_own), 'PT403', null, 'and only through the Gatekeeper');
  return next is(t.copy(a.id, m, new_sha => repeat('a', 64)) ->> 'object', 'shops/' || a.id || '/' || repeat('a', 64), 'a new copy goes into the folder of its shop');
  return next throws_ok(format('select t.copy(%L, %L, null, %L)', a.id, m, '../' || repeat('a', 61)), 'PT422', null, 'and nowhere else');
  return next throws_ok(format('select t.copy(%L, %L, %L, %L)', a.id, m, v_own, repeat('a', 64)), 'PT422', null, 'one thing at a time');
end $$;

create function cases.sweep_finds_every_job_that_nobody_takes() returns setof text language plpgsql as $$
declare
  waits t.shop := t.guest();
  left_active t.shop := t.guest();
  done t.shop := t.guest();
  paused t.shop := t.guest();
  half t.shop := t.guest();
  over t.shop := t.guest();
  m t.machine;
begin
  perform t.guest(), t.add(waits, t.id(1), 'ONE'), t.add(waits, t.id(2), 'TWO');
  perform t.add(left_active, t.id(3), 'ONE'), t.claim(t.boot(left_active.id));
  perform t.add(done, t.id(4), 'ONE'), t.save(t.boot(done.id));
  perform t.add(paused, t.id(5), 'ONE'), public.pause_line('lunch', paused.key);
  perform t.add(half, t.id(6), 'ONE'), t.add(half, t.id(7), 'TWO'), t.claim(t.boot(half.id)), public.pause_line('lunch', half.key);
  perform t.add(over, t.id(8), 'ONE');
  update private.shops s set ends_at = now() - interval '1 second' where s.id = over.id;
  return next set_eq(format('select (x ->> ''shopId'')::uuid, (x ->> ''waiting'')::integer from jsonb_array_elements(public.open_work(%L)) x', t.gate()),
    format('values (%L::uuid, 2), (%L, 0), (%L, 0)', waits.id, left_active.id, half.id), 'what waits and what was left, and no line that is paused, done or empty');
  return next is(t.state(over.id, t.id(8)), 'dropped', 'a shop that is over is cleaned up');
  return next is(jsonb_array_length(public.open_work(t.gate(), 1)), 1, 'not more than was asked for');
  return next throws_ok(format('select public.open_work(%L)', t.checker()), 'PT403', null, 'only for the Gatekeeper');
end $$;

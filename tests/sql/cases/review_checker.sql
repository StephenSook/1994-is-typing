-- Points 3 and 4 of the review of PR 26. Each says what should hold, so it is red until the repair.
set search_path = tap, public;
create function cases.setup() returns void language sql as $$ select t.program(); select t.keys() $$;
create function t.copy(shop uuid, m t.machine, object text default null, new_sha text default null) returns jsonb language sql as $$
  select public.machine_copy(shop, m.fence, m.secret, m.runner, t.gate(), object, new_sha)
$$;

create function cases.a_preview_cannot_name_the_copy_of_another_shop() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  b t.shop := t.guest();
  m t.machine := t.boot(a.id);
  o t.machine := t.boot(b.id);
  n jsonb;
  v_theirs text;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m);
  perform t.add(b, t.id(2), 'SECRET CUSTOMER'), t.save(o);
  select c.object into v_theirs from private.copies c where c.shop_id = b.id and c.rev = 1;
  return next throws_ok(format('select t.copy(%L, %L, %L)', a.id, m, v_theirs), 'PT422', null, 'control: refused before the preview');
  perform public.preview_undo(t.id(1), t.head(a.id), a.key);
  n := public.next_preview(m.shop, m.fence, m.secret, m.runner);
  perform public.preview_made(m.shop, m.fence, m.secret, m.runner, (n ->> 'previewId')::uuid,
    jsonb_build_object('sha', repeat('5', 64), 'object', v_theirs, 'diff', '{"deleted": []}'::jsonb));
  return next throws_ok(format('select t.copy(%L, %L, %L)', a.id, m, v_theirs), 'PT422', null, 'and refused after a preview that names it');
end $$;

create function cases.a_machine_that_nobody_wrote_down_does_not_hold_a_shop_for_ever() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  s uuid := t.real_shop('padaria');
  m t.machine := t.reserve(s);
  r jsonb;
begin
  perform t.sign_in('padaria-owner');
  perform public.add_job(t.job(s, t.id(1), jsonb_build_object('values', t.vals('RUI'))));
  perform t.ready(m);                                       -- the Lambda died between RunMicrovm and machine_started
  update private.machines x set reserved_at = now() - interval '3 days', ready_at = now() - interval '3 days' where x.shop_id = s;
  r := public.reserve_machine(s, repeat('a', 64), t.gate());
  return next diag(r::text);
  return next ok((r ->> 'mustStart')::boolean or r ? 'machineId', 'after 3 days somebody may start a new one, or can look at the old one');
end $$;

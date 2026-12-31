-- What a phone, a page or a stranger can do.
set search_path = tap, public;

create function cases.setup() returns void language sql as $$ select t.program(); select t.keys() $$;

create function cases.guest_shop_opens_without_a_session() returns setof text language plpgsql as $$
declare
  g jsonb := public.open_guest_shop();
begin
  return next is((select array_agg(k order by k) from jsonb_object_keys(g) k), array['endsAt', 'guestCredential', 'shopId'], 'exactly a GuestShop');
  return next matches(g ->> 'endsAt', '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$', 'a time the contract can read');
  return next is(jsonb_array_length(public.find_records((g ->> 'shopId')::uuid, 'customer', '', g ->> 'guestCredential')), 3, 'the starting book is there');
  return next is((select count(*)::int from private.guest_sessions s where strpos(s::text, g ->> 'guestCredential') > 0), 0, 'the credential itself is nowhere');
  return next is((select c.sha from private.copies c where c.shop_id = (g ->> 'shopId')::uuid and c.rev = 0), repeat('0', 64), 'revision 0 is the starting book');
  return next is((select count(*)::int from private.copy_records c where c.shop_id = (g ->> 'shopId')::uuid and c.rev = 0), 3, 'and it is kept whole');
end $$;

create function cases.too_many_guest_shops_are_refused() returns setof text language plpgsql as $$
begin
  perform set_config('request.headers', '{"cloudfront-viewer-address": "203.0.113.7:4711"}', true);
  perform public.open_guest_shop() from generate_series(1, 10);
  return next throws_ok('select public.open_guest_shop()', 'PT429', null, 'the eleventh in a minute from one address');
  perform set_config('request.headers', '{"cloudfront-viewer-address": "203.0.113.8:4711"}', true);
  return next lives_ok('select public.open_guest_shop()', 'another address');
  return next is((select count(*)::int from private.guest_opens o where strpos(o::text, '203.0.113') > 0), 0, 'no address is kept');
  update private.settings set opens_for_everyone = 11;
  return next throws_ok('select public.open_guest_shop()', 'PT429', null, 'the limit for everyone');
end $$;

create function cases.other_shop_sees_nothing() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  b t.shop := t.guest();
begin
  perform t.add(a, t.id(1), 'MARIA EXAMPLE');
  return next is(public.read_job(t.id(1), b.key), null, 'b has no such number');
  return next throws_ok(format('select public.read_job(%L, %L, %L)', t.id(1), b.key, a.id), 'PT404', null, 'b may not ask in the name of a');
  return next throws_ok(format('select public.find_records(%L, %L, %L, %L)', a.id, 'customer', '', b.key), 'PT404', null, 'nor look into its book');
  return next throws_ok(format('select t.add((%L, %L)::t.shop, t.id(2), %L)', a.id, b.key, 'EVIL'), 'PT404', null, 'nor write into its line');
  return next is(t.add(b, t.id(1), 'OTHER EXAMPLE') ->> 'state', 'waiting', 'the same number is free in b, and nothing says that a has it');
end $$;

create function cases.not_yours_and_not_there_look_the_same() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  b t.shop := t.guest();
  w text;
  said text[] := '{}';
  v text; m text; d text;
begin
  -- of a, of nobody, not even a number, and none at all
  foreach w in array array[quote_literal(a.id), quote_literal(t.id(77)), '''x''', 'null'] loop
    begin
      execute format('select public.add_job(jsonb_build_object(''shopId'', %s, ''id'', t.id(1)), %L)', w, b.key);
    exception when others then
      get stacked diagnostics v = returned_sqlstate, m = message_text, d = pg_exception_detail;
      said := said || (v || m || d);
    end;
  end loop;
  return next is(said, array_fill('PT404not foundnot_found'::text, array[4]), 'four times the same answer, letter for letter');
  return next throws_ok(format('select public.read_job(%L, %L)', t.id(1), repeat('a', 64)), 'PT404', null, 'a key that opens nothing');
  return next throws_ok(format('select public.read_job(%L, %L)', t.id(1), repeat('a', 100000)), 'PT404', null, 'a very long key');
  return next throws_ok(format('select public.read_job(%L)', t.id(1)), 'PT401', null, 'nobody at all');
  perform set_config('request.method', 'GET', true);
  return next throws_ok(format('select public.read_job(%L, %L)', t.id(1), b.key), 'PT405', null, 'a key in an address is refused');
end $$;

create function cases.same_id_same_body_is_one_job() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  one jsonb := t.add(a, t.id(1), 'MARIA EXAMPLE');
begin
  return next is(one, jsonb_build_object('id', t.id(1), 'kind', 'add', 'state', 'waiting', 'stateVersion', 1, 'queuePosition', 0), 'what the phone reads');
  return next is(t.add(a, t.id(1), 'MARIA EXAMPLE'), one, 'asked again: the same answer');
  return next is((select count(*)::int from private.jobs), 1, 'one job');
  return next is(public.read_job(t.id(1), a.key), one, 'and the same when it is read');
end $$;

create function cases.same_id_other_body_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
begin
  perform t.add(a, t.id(1), 'MARIA EXAMPLE');
  return next throws_ok(format('select t.add((%L, %L)::t.shop, t.id(1), %L)', a.id, a.key, 'OTHER EXAMPLE'), 'PT409', null, 'one number, one entry');
  return next is((select j.request #>> '{values,name}' from private.jobs j), 'MARIA EXAMPLE', 'the first one stays as it was');
end $$;

create function cases.wake_is_written_with_the_job() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
begin
  perform t.add(a, t.id(1), 'MARIA EXAMPLE');
  return next is((select count(*)::int from private.wakes w where w.shop_id = a.id and w.job_id = t.id(1) and w.done_at is null), 1, 'one open wake');
  return next results_eq('select e.event_no, e.state_version, e.body from private.state_events e',
    format('values (1, 1, %L::jsonb)', jsonb_build_object('id', t.id(1), 'kind', 'add', 'state', 'waiting', 'stateVersion', 1, 'rev', 0, 'queuePosition', 0)),
    'one event, without a name in it');
end $$;

create function cases.practice_and_old_pc_jobs_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  p text;
begin
  foreach p in array array['practice', 'old_pc', 'CLOUD', ''] loop
    return next throws_ok(format('select public.add_job(%L, %L)', t.job(a.id, t.id(1), jsonb_build_object('place', p, 'values', t.vals('MARIA'))), a.key), 'PT422', null, 'place ' || p);
  end loop;
  foreach p in array array['desk', 'undo', 'restore', 'import', 'delete'] loop
    return next throws_ok(format('select public.add_job(%L, %L)', t.job(a.id, t.id(1), jsonb_build_object('kind', p, 'values', t.vals('MARIA'))), a.key), 'PT422', null, 'kind ' || p);
  end loop;
  return next is((select count(*)::int from private.jobs), 0, 'nothing came in');
end $$;

create function cases.stale_place_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
begin
  update private.shops s set place_version = 2 where s.id = a.id;
  return next throws_ok(format('select t.add((%L, %L)::t.shop, t.id(1), %L)', a.id, a.key, 'MARIA'), 'PT409', null, 'the shop has moved since');
  update private.shops s set place_version = 1, write_place = 'old_pc' where s.id = a.id;
  return next throws_ok(format('select t.add((%L, %L)::t.shop, t.id(1), %L)', a.id, a.key, 'MARIA'), 'PT409', null, 'the shop types on its own computer');
end $$;

create function cases.values_are_checked_against_the_form() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  bad record;
begin
  for bad in select * from (values
      ('a field nobody knows', t.vals('MARIA') || '{"salary": "1"}'), ('an empty box that must be filled', t.vals('  ')),
      ('one letter too long', t.vals(repeat('A', 36))), ('small letters', t.vals('Maria')), ('a letter the table lacks', t.vals('MARIA €')),
      ('two lines', t.vals(E'MARIA\nEXAMPLE')), ('not one of the choices', t.vals('MARIA') || '{"group": "X"}'),
      ('a number that is no text', t.vals('MARIA') || '{"phone": 4045550100}'), ('a box is missing', t.vals('MARIA') - 'city'), ('no boxes', '{}'), ('a list', '[]')
    ) v(why, vals) loop
    return next throws_ok(format('select public.add_job(%L, %L)', t.job(a.id, t.id(1), jsonb_build_object('values', bad.vals)), a.key), 'PT422', null, bad.why);
  end loop;
  return next is(public.add_job(t.job(a.id, t.id(1), jsonb_build_object('values', t.vals('JOSÉ EXAMPLE') - 'x')), a.key) ->> 'state', 'waiting', 'without the number, with a proven accent');
  return next is(public.add_job(t.job(a.id, t.id(2), jsonb_build_object('values', t.vals('RUI EXAMPLE') || '{"code": "77"}')), a.key) ->> 'state', 'waiting', 'a number may be asked for too');
  return next throws_ok(format('select public.add_job(%L, %L)', t.job(a.id, t.id(3), jsonb_build_object('values', t.vals(repeat('A', 30000)))), a.key), 'PT413', null, 'far too long');
  return next throws_ok(format('select public.add_job(%L, %L)', t.job(a.id, t.id(3), jsonb_build_object('values', t.vals('RUI'), 'more', 1)), a.key), 'PT422', null, 'a key that the contract does not know');
end $$;

create function cases.unproven_table_takes_plain_letters_only() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
begin
  update private.forms f set form = jsonb_set(f.form, '{text,storage,proof}', '"none"');
  return next throws_ok(format('select t.add((%L, %L)::t.shop, t.id(1), %L)', a.id, a.key, 'JOSÉ'), 'PT422', null, 'an accent that nobody proved');
  return next throws_ok(format('select t.add((%L, %L)::t.shop, t.id(1), %L)', a.id, a.key, 'JOSE-MARIA'), 'PT422', null, 'a dash');
  return next is(t.add(a, t.id(1), 'JOSE MARIA 2') ->> 'state', 'waiting', 'plain letters');
end $$;

create function cases.two_saves_of_one_draft_one_job() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  send text := format('select public.add_job(t.job(%L, t.id(%%s), jsonb_build_object(''values'', t.vals(''MARIA''), ''draft'', jsonb_build_object(''id'', t.id(50), ''version'', %%s))), %L)', a.id, a.key);
begin
  insert into private.drafts (shop_id, id, version, form_id, form_version, "values") values (a.id, t.id(50), 2, 'customer', 1, '{}');
  return next throws_ok(format(send, 1, 1), 'PT409', null, 'an older draft than the one on the table');
  return next lives_ok(format(send, 1, 2), 'the first one');
  return next throws_ok(format(send, 2, 2), 'PT409', null, 'the second one is told');
  return next lives_ok(format(send, 1, 2), 'the first phone may ask again');
  return next is((select array_agg(j.id) from private.jobs j), array[t.id(1)], 'one job');
  return next is((select d.job_id from private.drafts d), t.id(1), 'and the draft knows it');
end $$;

create function cases.two_edits_same_hash_second_is_conflict() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  old jsonb := t.edit_of(a, t.id(2), '1', '{"city": "SANTOS"}');
begin
  return next is(public.add_job(t.edit_of(a, t.id(1), '1', '{"city": "CURITIBA"}'), a.key) ->> 'state', 'waiting', 'the record is as it was seen');
  -- somebody else was faster
  perform private.put_record((select s from private.shops s where s.id = a.id), 'customer', '1', t.vals('ANA EXAMPLE', 'RECIFE') || '{"code": "1"}', 0);
  return next is(public.add_job(old, a.key) - 'stateVersion', jsonb_build_object('id', t.id(2), 'kind', 'edit', 'state', 'conflict', 'reason', 'record_moved'), 'the second one is told at once');
  return next is((select w.done_at is not null from private.wakes w where w.job_id = t.id(2)), true, 'and no machine starts for it');
end $$;

create function cases.an_edit_cannot_change_the_number_or_name_no_record() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
begin
  return next throws_ok(format('select public.add_job(%L, %L)', t.edit_of(a, t.id(1), '1', '{"code": "9"}'), a.key), 'PT422', null, 'another number');
  return next throws_ok(format('select public.add_job(%L, %L)', t.edit_of(a, t.id(1), '1', '{"city": "SANTOS"}') - 'editsRow', a.key), 'PT422', null, 'no record');
  return next throws_ok(format('select public.add_job(%L, %L)', t.edit_of(a, t.id(1), '1', '{"name": ""}'), a.key), 'PT422', null, 'a box that must be filled');
  return next is(public.add_job(jsonb_set(t.edit_of(a, t.id(1), '1', '{"city": ""}'), '{editsRow,key}', '"99"'), a.key) ->> 'state', 'conflict', 'a record that is not there (any more)');
end $$;

-- Staff may not see the telephone number in this shop.
create function cases.hidden_field_never_reaches_staff() returns setof text language plpgsql as $$
declare
  shop uuid := t.real_shop('padaria');
  seen jsonb;
begin
  update private.forms f set form = jsonb_set(f.form, array['fields', x.n::text], x.f || '{"hiddenFor": ["staff"]}')
    from (select n - 1 as n, e as f from jsonb_array_elements(t.given('form') -> 'fields') with ordinality q(e, n) where e ->> 'key' = 'phone') x;
  perform private.put_record(s, 'customer', '1', t.vals('ANA EXAMPLE') || '{"code": "1"}', 0) from private.shops s where s.id = shop;

  perform t.sign_in('padaria-staff');
  seen := public.find_records(shop, 'customer', 'ANA');
  return next is(seen #> '{0,values}' ? 'phone', false, 'the value is not in the record');
  return next is(seen #>> '{0,values,name}', 'ANA EXAMPLE', 'the rest is');
  return next is(public.find_records(shop, 'customer', '0019555'), '[]', 'a search for it finds nothing');
  return next is(seen #>> '{0,hash}', private.seen_hash((t.vals('ANA EXAMPLE') || '{"code": "1"}') - 'phone'), 'the hash is made without it');
  return next throws_ok(format('select public.add_job(%L)', t.job(shop, t.id(1), jsonb_build_object('values', t.vals('RUI')))), 'PT422', 'this form has no such field', 'and it does not exist for staff');

  perform t.sign_in('padaria-owner');
  return next is(public.find_records(shop, 'customer', '0019555') #>> '{0,values,phone}', '00195550101', 'the owner sees it');
  return next is(public.add_job(t.job(shop, t.id(1), jsonb_build_object('values', t.vals('RUI')))) ->> 'state', 'waiting', 'and may write it');
end $$;

create function cases.somebody_with_two_shops_says_which() returns setof text language plpgsql as $$
declare
  one uuid := t.real_shop('one');
  two uuid := t.real_shop('two');
begin
  insert into private.members values (two, 'one-owner', 'staff');
  perform t.sign_in('one-owner');
  perform public.add_job(t.job(two, t.id(1), jsonb_build_object('values', t.vals('RUI'))));
  return next is(public.read_job(t.id(1)) ->> 'state', 'waiting', 'the number of the job says enough');
  return next throws_ok('select private.enter(null, null)', 'PT422', null, 'without one it is not clear');
  return next is((private.enter(two, null)).role, 'staff', 'the role belongs to the shop');
  return next throws_ok(format('select private.only_owner(private.enter(%L, null))', two), 'PT403', null, 'an owner of one shop is staff in the other');
end $$;

create function cases.full_line_is_refused_and_an_ended_session_too() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
begin
  update private.settings set waiting_jobs = 2;
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO');
  return next is(public.read_job(t.id(2), a.key) ->> 'queuePosition', '1', 'one is before it');
  return next throws_ok(format('select t.add((%L, %L)::t.shop, t.id(3), %L)', a.id, a.key, 'THREE'), 'PT429', null, 'the line is full');
  return next is(t.add(a, t.id(2), 'TWO') ->> 'state', 'waiting', 'a repeated one is still answered');
  return next is(public.end_guest_session(a.key), '{"ended": true}', 'the phone leaves');
  return next throws_ok(format('select public.read_job(%L, %L)', t.id(1), a.key), 'PT404', null, 'and its key opens nothing any more');
  return next throws_ok(format('select public.end_guest_session(%L)', a.key), 'PT404', null, 'twice is once');
end $$;

create function cases.the_functions_run_as_a_visitor() returns setof text language plpgsql as $$
declare
  g jsonb;
  j jsonb := t.job(t.id(1), t.id(1), jsonb_build_object('values', t.vals('MARIA')));
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    g := public.open_guest_shop();
    g := public.add_job(j || jsonb_build_object('shopId', g -> 'shopId'), g ->> 'guestCredential') || g;
    g := public.read_job((g ->> 'id')::uuid, g ->> 'guestCredential') || jsonb_build_object('found', public.find_records((g ->> 'shopId')::uuid, 'customer', 'ana', g ->> 'guestCredential'));
    reset role;
    return next is(g ->> 'state', 'waiting', r || ' can open a shop, send and read');
    return next is(jsonb_array_length(g -> 'found'), 1, r || ' can search');
  end loop;
end $$;

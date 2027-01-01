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
  return next throws_ok(format('select public.read_job(%L, %L, %L)', t.id(1), b.key, a.id), 'PT410', null, 'b may not ask in the name of a');
  return next throws_ok(format('select public.find_records(%L, %L, %L, %L)', a.id, 'customer', '', b.key), 'PT410', null, 'nor look into its book');
  return next throws_ok(format('select t.add((%L, %L)::t.shop, t.id(2), %L)', a.id, b.key, 'EVIL'), 'PT410', null, 'nor write into its line');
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
  return next is(said, array_fill('PT410this shop is not open to yougone'::text, array[4]), 'four times the same answer, letter for letter');
  return next throws_ok(format('select public.read_job(%L, %L)', t.id(1), repeat('a', 64)), 'PT410', null, 'a key that opens nothing');
  return next throws_ok(format('select public.read_job(%L, %L)', t.id(1), repeat('a', 100000)), 'PT410', null, 'a very long key');
  return next throws_ok(format('select public.read_job(%L)', t.id(1)), 'PT401', null, 'nobody at all');
  perform set_config('request.method', 'GET', true);
  return next throws_ok(format('select public.read_job(%L, %L)', t.id(1), b.key), 'PT405', null, 'a key in an address is refused');
end $$;

create function cases.same_id_same_body_is_one_job() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  one jsonb := t.add(a, t.id(1), 'MARIA EXAMPLE');
begin
  return next is(one, jsonb_build_object('id', t.id(1), 'shopId', a.id, 'rightsVersion', 1, 'kind', 'add', 'state', 'waiting', 'stateVersion', 1, 'queuePosition', 0), 'what the phone reads');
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
  -- The only box of this form with choices is one that nobody sends, so another one gets some.
  update private.forms f set form = jsonb_set(f.form, '{fields,5,box,choices}', '["SP", "RJ"]');
  for bad in select * from (values
      ('a field nobody knows', t.vals('MARIA') || '{"salary": "1"}'), ('an empty box that must be filled', t.vals('  ')),
      ('one letter too long', t.vals(repeat('A', 36))), ('small letters', t.vals('Maria')), ('a letter the table lacks', t.vals('MARIA €')),
      ('two lines', t.vals(E'MARIA\nEXAMPLE')), ('not one of the choices', t.vals('MARIA') || '{"state": "XX"}'), ('the number that the program picks', t.vals('MARIA') || '{"code": "77"}'),
      ('what the form fixes', t.vals('MARIA') || '{"group": "N"}'),
      ('a number that is no text', t.vals('MARIA') || '{"phone": 4045550100}'), ('a box is missing', t.vals('MARIA') - 'city'), ('no boxes', '{}'), ('a list', '[]')
    ) v(why, vals) loop
    return next throws_ok(format('select public.add_job(%L, %L)', t.job(a.id, t.id(1), jsonb_build_object('values', bad.vals)), a.key), 'PT422', null, bad.why);
  end loop;
  return next is(public.add_job(t.job(a.id, t.id(1), jsonb_build_object('values', t.vals('JOSÉ EXAMPLE') - 'x')), a.key) ->> 'state', 'waiting', 'without the number, with a proven accent');
  return next is((select j.request -> 'values' from private.jobs j), t.vals('JOSÉ EXAMPLE') || '{"group": "N"}', 'the shop writes what the form fixes, and nobody writes the number');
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
  g jsonb;
begin
  insert into private.drafts (shop_id, id, version, form_id, form_version, "values") values (a.id, t.id(50), 2, 'customer', 1, '{}');
  return next throws_ok(format(send, 1, 1), 'PT409', null, 'an older draft than the one on the table');
  return next lives_ok(format(send, 1, 2), 'the first one');
  execute format(send, 2, 2) into g;
  return next is(array[g ->> 'id', g ->> 'draftId', g ->> 'state'], array[t.id(1)::text, t.id(50)::text, 'waiting'], 'the second one gets the entry of the first, and the draft that it comes from');
  return next is(public.read_job(t.id(2), a.key), null, 'its own number was never used');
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
  return next is(public.add_job(old, a.key) - 'stateVersion', jsonb_build_object('id', t.id(2), 'shopId', a.id, 'rightsVersion', 1, 'kind', 'edit', 'state', 'conflict', 'reason', 'record_moved'), 'the second one is told at once');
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
  update private.forms f set form = jsonb_set(f.form, '{rowKey,picked}', 'false');
  return next throws_ok(format('select public.add_job(%L, %L)', t.edit_of(a, t.id(2), '1', '{"code": "9"}'), a.key), 'PT422', null, 'also where a person types the number of a new record');
  return next throws_ok(format('select t.add((%L, %L)::t.shop, t.id(3), %L)', a.id, a.key, 'RUI'), 'PT422', null, 'who cannot leave it out there');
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
  perform t.sign_in('padaria-staff');
  perform public.add_job(t.job(shop, t.id(2), jsonb_build_object('values', t.vals('EVA') - 'phone')));
  return next is((select j.request #>> '{values,phone}' from private.jobs j where j.id = t.id(2)), '', 'a new record of staff has an empty one');
end $$;

create function cases.somebody_with_two_shops_says_which() returns setof text language plpgsql as $$
declare
  one uuid := t.real_shop('one');
  two uuid := t.real_shop('two');
begin
  insert into private.members values (two, 'one-owner', 'staff');
  perform t.sign_in('one-owner');
  return next throws_ok(format('select public.add_job(%L)', t.job(two, t.id(1), jsonb_build_object('values', t.vals('RUI')))), 'PT409', null, 'the shop in the entry is no answer to "which one"');
  return next throws_ok(format('select public.add_job(%L, null, %L)', t.job(two, t.id(1), jsonb_build_object('values', t.vals('RUI'))), one), 'PT410', null, 'and the two must agree');
  return next is(public.add_job(t.job(two, t.id(1), jsonb_build_object('values', t.vals('RUI'))), shop_id => two) ->> 'shopId', two::text, 'with both it goes in');
  return next is(public.read_job(t.id(1), shop_id => two) ->> 'state', 'waiting', 'and can be read');
  return next throws_ok(format('select public.read_job(%L)', t.id(1)), 'PT409', null, 'reading asks the same question');
  return next throws_ok('select private.enter(null, null)', 'PT409', null, 'without one it is not clear');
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
  return next throws_ok(format('select public.read_job(%L, %L)', t.id(1), a.key), 'PT410', null, 'and its key opens nothing any more');
  return next throws_ok(format('select public.end_guest_session(%L)', a.key), 'PT410', null, 'twice is once');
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

create function cases.a_search_is_never_cut() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  s private.shops;
begin
  select * into s from private.shops x where x.id = a.id;
  perform private.put_record(s, 'customer', i::text, t.vals('NAME ' || i) || jsonb_build_object('code', i::text, 'group', 'N'), 0) from generate_series(4, 50) i;
  return next is(jsonb_array_length(public.find_records(a.id, 'customer', '', a.key)), 50, 'fifty fit');
  perform private.put_record(s, 'customer', '51', t.vals('NAME 51') || '{"code": "51"}', 0);
  return next is(t.word(format('select public.find_records(%L, ''customer'', '''', %L)', a.id, a.key)), 'PT422 search_too_wide', 'one more, and nobody gets a list that looks whole');
  return next is(jsonb_array_length(public.find_records(a.id, 'customer', 'name 1', a.key)), 10, 'a narrower one is answered');
  perform private.put_record(s, 'customer', i::text, t.vals('NAME 1') || jsonb_build_object('code', i::text), 0) from generate_series(52, 120) i;
  return next is((select array_agg(x ->> 'key') from jsonb_array_elements(public.find_records(a.id, 'customer', '1', a.key)) x), array['1'], 'too many, but one of them has exactly this number');
  update private.records x set "values" = x."values" || jsonb_build_object('address', repeat('A', 1100000)) where x.key = '41';
  return next is(t.word(format('select public.find_records(%L, ''customer'', ''NAME 4'', %L)', a.id, a.key)), 'PT422 search_too_wide', 'also when the bytes are too many');
  return next is(t.word(format('select public.find_records(%L, ''customer'', ''41'', %L)', a.id, a.key)), 'PT422 answer_too_large', 'and one that is too large alone says so');
  return next is(t.word(format('select public.find_records(%L, ''supplier'', '''', %L)', a.id, a.key)), 'PT422 no_such_form', 'an unknown form is no empty book');
end $$;

create function cases.a_record_names_the_book_that_changed_it() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.add(a, t.id(2), 'TWO'), t.save(m);
  return next results_eq(format('select (x ->> ''rev'')::integer, x ->> ''copy'' from jsonb_array_elements(public.find_records(%L, ''customer'', '''', %L)) x order by (x ->> ''key'')::integer', a.id, a.key),
    'select c.rev, c.sha from (values (1, 0), (2, 0), (3, 0), (4, 1), (5, 2)) v(key, rev) join private.copies c using (rev) order by v.key', 'the hash is of the book at that revision, and not of the newest one');
end $$;

create function cases.an_answer_that_is_too_large_says_so() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  j jsonb;
  p jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.add(a, t.id(2), 'TWO'), t.save(m);
  update private.jobs x set receipt = jsonb_set(x.receipt, '{found,name}', to_jsonb(repeat('A', 1100000))) where x.id = t.id(2);
  j := public.read_job(t.id(2), a.key);
  return next is(j, jsonb_build_object('id', t.id(2), 'shopId', a.id, 'rightsVersion', 1, 'kind', 'add', 'state', 'saved', 'stateVersion', 4, 'receiptTooLarge', true), 'the job without its receipt');
  update private.jobs x set receipt = jsonb_set(x.receipt, '{found,name}', to_jsonb(repeat('A', 600000)));
  p := public.shop_picture(m.shop, m.fence, m.secret, m.runner, t.session(a)::uuid);
  return next is((select array_agg(x ->> 'id') from jsonb_array_elements(p -> 'jobs') x), array[t.id(2)::text], 'a picture has the newest ones, as many as fit');
  return next ok(octet_length(p::text) <= 1048576, 'and is never larger than a message');
end $$;

-- ---------- two phones ----------

create function cases.rights_have_a_new_number_each_time() returns setof text language plpgsql as $$
declare
  shop uuid := t.real_shop('padaria');
  n integer;
begin
  perform t.sign_in('padaria-staff');
  n := (public.may_open(shop) ->> 'rightsVersion')::integer;
  update private.members x set role = 'owner' where x.user_id = 'padaria-staff';
  return next is((public.may_open(shop) ->> 'rightsVersion')::integer, n + 1, 'another role, another number');
  delete from private.members x where x.user_id = 'padaria-staff';
  return next throws_ok(format('select public.may_open(%L)', shop), 'PT410', null, 'somebody who left');
  insert into private.members values (shop, 'padaria-staff', 'staff');
  return next is((public.may_open(shop) ->> 'rightsVersion')::integer, n + 2, 'and came back never has an old one');
end $$;

create function cases.two_sign_ins_are_two_at_the_keyboard() returns setof text language plpgsql as $$
declare
  v_header text;
  shop uuid := t.real_shop('padaria');
  one text;
begin
  perform t.sign_in('padaria-owner', 'phone');
  one := public.may_open(shop) ->> 'session';
  return next is(public.may_open(shop) ->> 'session', one, 'one phone has one session');
  perform public.add_job(t.job(shop, t.id(1), jsonb_build_object('values', t.vals('RUI'))));
  perform t.sign_in('padaria-owner', 'page');
  return next isnt(public.may_open(shop) ->> 'session', one, 'the other one of the same person has its own');
  perform public.take_keyboard(t.id(2));
  return next isnt((select j.request ->> 'sessionId' from private.jobs j where j.id = t.id(2)), one, 'the keyboard is for the one that asked');
  return next is((select j.request ->> 'deviceId' from private.jobs j where j.id = t.id(2)), public.may_open(shop) ->> 'session', 'and it does not carry the device of the other one');
  foreach v_header in array array['', '{}', '{"x-sign-in": ""}', '{"x-sign-in": "one"}', '{"x-sign-in": "00000000-0000-4000-8000-00000000000A"}', '{"x-sign-in": "00000000-0000-4000-8000-000000000001 "}'] loop
    perform set_config('request.headers', v_header, true);
    return next throws_ok(format('select public.take_keyboard(%L)', t.id(3)), 'PT403', null, 'without a good number nobody can tell the phones apart, so nobody types: ' || v_header);
    return next ok(public.may_open(shop) ->> 'session' is not null, 'but the person still comes in');
  end loop;
end $$;

create function cases.a_second_phone_joins_and_leaves() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  b t.shop;
  i jsonb; g jsonb; w text; said text[] := '{}'; v text; m text; d text;
begin
  update private.settings set pages = 'https://pages.example';
  i := public.make_invitation(a.key);
  return next matches(i ->> 'link', '^https://pages.example/join#[0-9a-f]{64}$', 'a link with a secret behind the #');
  w := split_part(i ->> 'link', '#', 2);
  return next is((select count(*)::integer from private.invitations x where strpos(x::text, w) > 0), 0, 'which is nowhere in the database');
  return next is(public.inspect_invitation(w), jsonb_build_object('name', '', 'kind', 'guest', 'endsAt', i ->> 'endsAt'), 'what the phone shows before it joins');
  g := public.join_guest_shop(w);
  b := ((g ->> 'shopId')::uuid, g ->> 'guestCredential')::t.shop;
  return next is(array[b.id = a.id, b.key = a.key], array[true, false], 'the same shop, with a key of its own');
  return next is(t.add(b, t.id(1), 'FROM B') ->> 'state', 'waiting', 'it can send');
  return next is(public.list_joined(a.key) #>> '{0,invitationId}', i ->> 'invitationId', 'the first phone sees who joined');
  return query select throws_ok(format('select public.%s(%L)', f, b.key), 'PT403', null, 'the joined phone cannot call ' || f) from unnest(array['make_invitation', 'list_joined', 'end_guest_shop']) f;
  return next throws_ok(format('select public.end_guest_session(%L, %L)', b.key, i ->> 'invitationId'), 'PT403', null, 'nor take one out');

  perform public.end_guest_session(a.key, (i ->> 'invitationId')::uuid);
  return next throws_ok(format('select public.read_job(%L, %L)', t.id(1), b.key), 'PT410', null, 'the first phone takes it out');
  return next is(public.list_joined(a.key), '[]', 'and it is not in the list any more');
  return next is(public.read_job(t.id(1), a.key) ->> 'state', 'waiting', 'its entry stays');

  -- used, never there, ended by its owner, over by time
  i := public.make_invitation(a.key);
  perform public.end_guest_session(a.key, (i ->> 'invitationId')::uuid);
  g := public.make_invitation(a.key);
  update private.invitations x set ends_at = now() - interval '1 second' where x.id = (g ->> 'invitationId')::uuid;
  foreach w in array array[w, repeat('a', 64), 'x', split_part(i ->> 'link', '#', 2), split_part(g ->> 'link', '#', 2)] loop
    begin perform public.join_guest_shop(w); exception when others then get stacked diagnostics v = returned_sqlstate, m = message_text, d = pg_exception_detail; said := said || (v || m || d); end;
    begin perform public.inspect_invitation(w); exception when others then get stacked diagnostics v = returned_sqlstate, m = message_text, d = pg_exception_detail; said := said || (v || m || d); end;
  end loop;
  return next is(said, array_fill('PT410this invitation does not work any moregone'::text, array[10]), 'ten times the same answer, letter for letter');
end $$;

create function cases.the_first_phone_ends_the_shop() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  g jsonb; w text; other text;
begin
  w := split_part(public.make_invitation(a.key) ->> 'link', '#', 2);
  g := public.join_guest_shop(w);
  other := split_part(public.make_invitation(a.key) ->> 'link', '#', 2);
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO'), t.claim(m);
  return next is(public.end_guest_shop(a.key), '{"ended": true}', 'over');
  return next is(array[t.state(a.id, t.id(1)), t.state(a.id, t.id(2))], array['unsure', 'dropped'], 'its entries have ended, and only the one that waited was never typed');
  return query select throws_ok(format('select public.read_job(%L, %L)', t.id(1), k), 'PT410', null, 'no phone gets in') from unnest(array[a.key, g ->> 'guestCredential']) k;
  return next throws_ok(format('select public.join_guest_shop(%L)', other), 'PT410', null, 'and no open invitation works');
end $$;

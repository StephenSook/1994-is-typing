-- What a second reader found after everything was green. Each of these passed a wrong thing, or no test watched it.
set search_path = tap, public;

create function cases.setup() returns void language sql as $$ select t.program(); select t.keys() $$;

create function t.hide(field text) returns void language sql as $$
  update private.forms f set form = jsonb_set(f.form, array['fields', x.n::text], x.f || '{"hiddenFor": ["staff"]}')
    from (select n - 1 as n, e as f from private.forms o cross join lateral jsonb_array_elements(o.form -> 'fields') with ordinality y(e, n) where e ->> 'key' = field) x
$$;
-- The word of the refusal, or null when it went well.
create function t.word(call text) returns text language plpgsql as $$
declare
  w text;
begin
  execute call;
  return null;
exception when others then
  get stacked diagnostics w = pg_exception_detail;
  return sqlstate || ' ' || w;
end $$;

-- ---------- who is asking ----------

create function cases.dead_guest_key_opens_no_other_shop() returns setof text language plpgsql as $$
declare
  shop uuid := t.real_shop('padaria');
  a t.shop := t.guest();
begin
  perform t.sign_in('padaria-owner');
  perform public.pause_line('demo', a.key);
  return next results_eq('select s.kind from private.shops s where s.paused_reason is not null', array['guest'], 'a key says which shop, also for somebody who has signed in');
  return next is(public.pause_line('demo', a.key, shop) ->> 'paused', 'true', 'a shop that is named is that shop');
  update private.shops s set paused_reason = null;
  update private.guest_sessions g set ended_at = now();
  return next is(t.word(format('select public.pause_line(''demo'', %L)', a.key)), 'PT404 not_found', 'pause');
  return next is(t.word(format('select public.resume_line(%L)', a.key)), 'PT404 not_found', 'resume');
  return next is(t.word(format('select public.restore_copy(%L, 0, 1, %L)', t.id(1), a.key)), 'PT404 not_found', 'restore');
  return next is(t.word(format('select public.take_keyboard(%L, %L)', t.id(1), a.key)), 'PT404 not_found', 'the keyboard');
  return next is(t.word(format('select public.read_job(%L, %L)', t.id(1), a.key)), 'PT404 not_found', 'and it is not told to send the entry again');
  return next is((select count(*)::int from private.shops s where s.paused_reason is not null), 0, 'nothing happened to the real shop');
end $$;

create function cases.checker_needs_the_secret_of_the_machine() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  b t.shop := t.guest();
  m t.machine := t.boot(a.id);
  o t.machine := t.boot(b.id);
  c jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m);
  perform t.checking(m, c);
  return next is(public.check_job(a.id, m.fence, m.secret, m.runner, t.id(1), 1, t.checker()) ->> 'parentRev', '0', 'the machine of this shop is heard');
  return next is(t.word(format('select public.check_job(%L, %s, %L, 1, %L, 1, %L)', a.id, m.fence, o.secret, t.id(1), t.checker())), 'PT403 old_fence', 'the machine of another shop is not');
  return next is(t.word(format('select public.check_job(%L, %s, null, 1, %L, 1, %L)', a.id, m.fence, t.id(1), t.checker())), 'PT403 old_fence', 'nobody is not');
end $$;

-- ---------- what the checker says ----------

create function cases.half_a_verdict_is_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  good jsonb;
  p text;
begin
  perform t.add(a, t.id(1), 'MARIA EXAMPLE');
  c := t.claim(m);
  good := t.verdict(c);
  perform t.checking(m, c);
  foreach p in array array['ok', 'parentSha', 'sha', 'object', 'requestHash', 'diff', 'records', 'proof', 'records,added', 'records,changed', 'records,deleted',
      'records,added,0,key', 'records,added,0,values', 'records,added,0,other', 'records,added,0,formId', 'proof,jobId', 'proof,ms', 'proof,otherFilesChanged', 'proof,file',
      'proof,changedRowKey', 'proof,rowsBefore', 'proof,rowsAfter', 'proof,asked', 'proof,screenReadback', 'proof,found', 'proof,askedBytes', 'proof,foundBytes', 'proof,notSeenOnScreen',
      'proof,reopenedSame'] loop
    return next is(t.word(format('select t.check(%L, %L, %L)', m, c, good #- string_to_array(p, ','))), 'PT422 bad_verdict', 'without ' || p);
  end loop;
  foreach p in array array['proof,ms|"7"', 'proof,ms|-1', 'proof,ms|1.5', 'proof,rowsBefore|null', 'proof,askedBytes,name|null', 'proof,found,name|7', 'records,added|null', 'records,added,0|1',
      'records,added,0,values,name|null', 'mapVersion|"one"', 'ok|"true"'] loop
    return next is(t.word(format('select t.check(%L, %L, %L)', m, c, jsonb_set(good, string_to_array(split_part(p, '|', 1), ','), split_part(p, '|', 2)::jsonb))), 'PT422 bad_verdict', p);
  end loop;
  return next is((select count(*)::int from private.checks) + (select count(*)::int from private.check_failures), 0, 'nothing of it was written down');
  return next is(t.check(m, c, good) ->> 'ok', 'true', 'and a whole one still counts');
end $$;

create function cases.each_part_of_a_receipt_counts() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine;
  c jsonb;
  b record;
  n integer := 0;
begin
  for b in select * from (values
      ('value', '{proof,askedBytes,name}', '""', '{proof,foundBytes,name}', '""', 'letters without bytes'),
      ('notSeenOnScreen', '{proof,notSeenOnScreen}', '["nonsense"]', null, null, 'a box that nobody asked for was not seen'),
      ('unasked_change', '{records,added,0,values,cic}', '"11122233399"', '{proof,asked,cic}', null, 'the file holds more than was sent')) x(word, at1, to1, at2, to2, why) loop
    n := n + 1;
    a := t.guest(); m := t.boot(a.id);
    declare
      v jsonb;
      vals jsonb := t.vals('MARIA');
    begin
      perform public.add_job(t.job(a.id, t.id(n), jsonb_build_object('values', vals)), a.key);
      c := t.claim(m);
      v := jsonb_set(t.verdict(c), b.at1::text[], b.to1::jsonb);
      if b.to2 is not null then v := jsonb_set(v, b.at2::text[], b.to2::jsonb); end if;
      if b.word = 'unasked_change' then
        -- A box that this role may not see is not sent, and the program put something there.
        update private.jobs j set request = j.request #- '{values,cic}' where j.shop_id = a.id;
        v := v #- '{proof,asked,cic}' #- '{proof,found,cic}' #- '{proof,screenReadback,cic}' #- '{proof,askedBytes,cic}' #- '{proof,foundBytes,cic}';
      end if;
      perform t.checking(m, c), t.check(m, c, v);
      return next is(t.word(format('select t.publish(%L, %L, %L)', m, c, v)), 'PT409 bad_proof_' || b.word, b.why);
    end;
  end loop;
end $$;

create function cases.counter_in_a_table_of_its_own_may_move() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
  p jsonb;
  counter jsonb := '[{"file": "COUNTER.DBF", "key": "1", "values": {}, "other": ["NEXT"]}]';
begin
  perform t.add(a, t.id(1), 'MARIA EXAMPLE');
  c := t.claim(m);
  v := jsonb_set(t.verdict(c), '{records,changed}', counter);
  perform t.checking(m, c), t.check(m, c, v);
  return next is(t.word(format('select t.publish(%L, %L, %L)', m, c, v)), 'PT409 bad_proof_rows', 'not when the map does not know it');
  update private.form_maps f set map = jsonb_set(f.map, '{sideChanges}', (f.map -> 'sideChanges') || '[{"file": "COUNTER.DBF", "kind": "counter", "column": "NEXT", "note": "the next number"}]');
  return next is(t.publish(m, c, v) ->> 'state', 'saved', 'the map knows it');
  return next is((select count(*)::int from private.records r where r.shop_id = a.id), 4, 'and it is no record of the form');

  p := t.preview(a, m, t.id(1));
  perform public.request_undo(t.id(2), (p ->> 'previewId')::uuid, a.key);
  c := t.claim(m);
  return next is(t.finish(m, c, jsonb_set(t.undo_verdict(c, '4'), '{records,changed}', counter)) ->> 'state', 'saved', 'an undo may move it too');
end $$;

create function cases.undo_must_say_what_went_and_what_stayed() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  p jsonb;
  c jsonb;
  v jsonb;
  bend text;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m);
  p := t.preview(a, m, t.id(1));
  perform public.request_undo(t.id(2), (p ->> 'previewId')::uuid, a.key);
  foreach bend in array array['{"laterJobsSame": false}', '{"goneRowKey": "1"}'] loop
    m := t.again(m);
    c := t.claim(m);
    v := t.undo_verdict(c, '4');
    v := jsonb_set(v, '{proof}', (v -> 'proof') || bend::jsonb);
    perform t.checking(m, c), t.check(m, c, v);
    return next is(t.word(format('select t.publish(%L, %L, %L)', m, c, v)), 'PT409 bad_proof_rows', bend);
  end loop;
end $$;

-- ---------- what staff may see ----------

create function cases.hidden_values_stay_hidden_everywhere() returns setof text language plpgsql as $$
declare
  shop uuid := t.real_shop('padaria');
  a t.shop := (shop, null)::t.shop;
  m t.machine;
  j jsonb;
  p jsonb;
  c jsonb;
begin
  perform t.hide('phone'), t.sign_in('padaria-owner');
  m := t.boot(shop);
  perform t.add(a, t.id(1), 'RUI'), t.save(m);
  perform t.sign_in('padaria-staff');
  j := public.read_job(t.id(1));
  return next is((select count(*)::int from jsonb_array_elements(j #> '{receipt,fields}') f where f ->> 'key' = 'phone'), 0, 'not in a receipt');
  return next is(j #> '{receipt,hidden}', 'true', 'which says that something is missing');

  perform public.add_job(t.job(shop, t.id(2), jsonb_build_object('values', t.vals('BY STAFF') - 'phone')));
  perform t.sign_in('padaria-owner'), t.add(a, t.id(3), 'NEXT');
  c := t.claim(m);
  perform public.give_up(shop, m.fence, m.secret, m.runner, t.id(2), 1, 'refused', 'TELEFONE 999888777 JA EXISTE');
  c := t.claim(m);
  perform public.give_up(shop, m.fence, m.secret, m.runner, t.id(3), 1, 'unsure', '999888777');
  return next is(public.read_job(t.id(2)) ->> 'reason', 'TELEFONE 999888777 JA EXISTE', 'the owner reads the words of the old program');
  perform t.sign_in('padaria-staff');
  return next is(public.read_job(t.id(2)) ->> 'reason', null, 'staff do not, because the program can say a hidden value');
  return next is((select array_agg(x ->> 'reason') from jsonb_array_elements(public.shop_picture(shop, m.fence, m.secret, m.runner, 'staff') -> 'jobs') x), array[null, null, null]::text[], 'and not in the first picture of a page');
  perform public.add_job(t.job(shop, t.id(4), jsonb_build_object('values', t.vals('MOVED') - 'phone')));
  update private.shops s set place_version = 2 where s.id = shop;
  perform t.claim(m);
  return next is(public.read_job(t.id(4)) ->> 'reason', 'place_moved', 'a word of ours is for everybody');
end $$;

create function cases.undo_preview_shows_only_what_the_role_may_see() returns setof text language plpgsql as $$
declare
  shop uuid := t.real_shop('padaria');
  a t.shop := (shop, null)::t.shop;
  m t.machine;
  p jsonb;
begin
  perform t.hide('phone'), t.sign_in('padaria-staff');
  m := t.boot(shop);
  perform public.add_job(t.job(shop, t.id(1), jsonb_build_object('values', t.vals('RUI') - 'phone')));
  perform t.save(m);
  p := t.preview(a, m, t.id(1));
  return next is(p #> '{gone,0,before}', '{"NOMCLI": "RUI"}', 'not the hidden column, and not one that no box stands for');
  return next is(p #> '{gone,0,beforeBytes}', '{"NOMCLI": "525549"}', 'and not its bytes');
  return next is((select array_agg(x order by x) from jsonb_object_keys(p #> '{gone,0}') x), array['after', 'afterBytes', 'before', 'beforeBytes', 'file', 'key', 'rowNumber'], 'exactly a RowChange');
  perform t.sign_in('padaria-owner');
  p := public.preview_undo(t.id(1), t.head(shop));
  return next is(p #>> '{gone,0,before,TELCLI}', '999888777', 'the owner sees it');
end $$;

create function cases.preview_without_rows_is_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  n jsonb;
  bad text;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), public.preview_undo(t.id(1), 1, a.key);
  n := public.next_preview(m.shop, m.fence, m.secret, m.runner);
  foreach bad in array array['{"sha": "x", "object": "o", "diff": {"deleted": []}}', format('{"sha": "%s", "object": "o"}', repeat('a', 64)), format('{"sha": "%s", "object": "o", "diff": {}}', repeat('a', 64)), '{}'] loop
    return next is(t.word(format('select public.preview_made(%L, %s, %L, %s, %L, %L)', m.shop, m.fence, m.secret, m.runner, n ->> 'previewId', bad)), 'PT422 bad_preview', left(bad, 40));
  end loop;
end $$;

-- ---------- the end of a shop, a machine and a place ----------

create function cases.ended_shop_is_cleaned_up_without_a_machine() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  b t.shop := t.guest();
  m t.machine := t.boot(b.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.add(b, t.id(2), 'TWO'), t.claim(m);
  update private.shops s set ends_at = now() - interval '1 second';
  return next is(public.reserve_machine(a.id, repeat('b', 64), t.gate()), '{"over": true}', 'no machine for a shop that is over');
  return next is(t.state(a.id, t.id(1)), 'dropped', 'and its entry has ended');
  return next is(public.machine_lost(m.reservation, t.gate()) ->> 'jobState', 'unsure', 'one that had begun ends too when its machine dies, and nobody says that nothing was typed');
  return next is((select count(*)::int from private.wakes w where w.done_at is null), 0, 'nobody has to wake anything');
end $$;

create function cases.waiting_job_always_has_an_open_wake() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.claim(m);
  return next is((select count(*)::int from private.wakes w where w.done_at is null), 0, 'somebody has it');
  perform public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), 1, 'machine');
  return next is(t.state(a.id, t.id(1)), 'waiting', 'it waits again');
  return next is((select count(*)::int from private.wakes w where w.done_at is null), 1, 'and somebody has to come again');
end $$;

create function cases.stopping_machine_finishes_and_takes_nothing_new() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
  r jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO');
  c := t.claim(m);
  v := t.verdict(c);
  return next is(public.machine_stopping(m.reservation, t.gate()), '{"stopping": true}', 'a stop is asked for');
  perform t.checking(m, c), t.check(m, c, v);
  return next is(t.publish(m, c, v) ->> 'state', 'saved', 'the entry it holds is finished');
  return next is(t.claim(m), null, 'the next one is not taken');
  r := public.reserve_machine(a.id, repeat('b', 64), t.gate());
  return next is(array[r ->> 'mustStart', r ->> 'state'], array['false', 'stopping'], 'and nobody starts a second one beside it');
end $$;

create function cases.machine_says_ready_with_its_own_number() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.reserve(a.id);
  own uuid := m.reservation;
begin
  m.reservation := t.id(77);
  return next is(t.word(format('select t.ready(%L)', m)), 'PT403 old_fence', 'a number that is not its own');
  m.reservation := own;
  return next is(t.ready(m) ->> 'state', 'ready', 'its own number');
end $$;

create function cases.book_in_another_place_gets_nothing() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO');
  c := t.claim(m);
  v := t.verdict(c);
  perform t.checking(m, c), t.check(m, c, v);
  update private.shops s set write_place = 'old_pc', place_version = 2;
  return next is(t.word(format('select t.publish(%L, %L, %L)', m, c, v)), 'PT409 place_moved', 'not at the end');
  m := t.again(m);
  return next is(t.claim(m), null, 'not after a takeover, and not from the line');
  return next is((select array_agg(j.state || ' ' || j.reason order by j.seq) from private.jobs j), array['conflict place_moved', 'conflict place_moved'], 'both say why');
end $$;

-- ---------- requests ----------

create function cases.numbers_must_be_numbers() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  good jsonb := t.job(a.id, t.id(1), jsonb_build_object('values', t.vals('ONE')));
  edit jsonb := t.edit_of(a, t.id(2), '1', '{"city": "SANTOS"}');
begin
  return next is(t.word(format('select public.add_job(%L, %L)', good || '{"formVersion": "1"}', a.key)), 'PT422 not_an_entry', 'the version of the form');
  return next is(t.word(format('select public.add_job(%L, %L)', good || '{"placeVersion": "1"}', a.key)), 'PT422 not_an_entry', 'the version of the place');
  return next is(t.word(format('select public.add_job(%L, %L)', jsonb_set(edit, '{editsRow,rowVersion}', '"1"'), a.key)), 'PT422 not_an_entry', 'the version of the record');
  return next is(public.add_job(edit, a.key) ->> 'state', 'waiting', 'a good one goes in');
end $$;

create function cases.both_halves_of_what_was_seen_count() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  e jsonb := t.edit_of(a, t.id(1), '1', '{"city": "SANTOS"}');
begin
  return next is(public.add_job(jsonb_set(e, '{editsRow,seenHash}', to_jsonb(repeat('a', 64))), a.key) ->> 'state', 'conflict', 'the version fits and the values do not');
end $$;

create function cases.keep_mine_is_only_for_an_edit() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), public.restore_copy(t.id(2), 0, 1, a.key), t.add(a, t.id(3), 'THREE');
  update private.shops s set head_rev = 0 where false;
  perform public.restore_copy(t.id(4), 0, 1, a.key), t.claim(m);
  update private.jobs j set state = 'conflict' where j.id = t.id(4);
  return next is(t.word(format('select public.keep_mine(%L, %L, 1, %L, %L)', t.id(5), t.id(4), repeat('a', 64), a.key)), 'PT409 not_in_conflict', 'a restore has no values to keep');
end $$;

create function cases.an_hour_has_a_limit_too() returns setof text language plpgsql as $$
begin
  update private.settings s set opens_a_minute = 100, opens_an_hour = 2, opens_for_everyone = 100;
  perform t.guest(), t.guest();
  return next is(t.word('select t.guest()'), 'PT429 too_many_shops', 'the third in an hour');
end $$;

-- ---------- the desk ----------

create function cases.lost_desk_work_is_unsure() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  r jsonb;
begin
  perform public.take_keyboard(t.id(1), a.key);
  c := t.claim_here(m, a);
  perform t.checking(m, c);
  r := public.report_failure(m.shop, m.fence, m.secret, m.runner, t.id(1), 1, 'machine');
  return next is(array[r ->> 'state', r ->> 'reason'], array['unsure', 'typing_lost'], 'a person typed, so nobody can say that nothing was typed');
  return next is(t.claim(m), null, 'and it does not come back');
end $$;

create function cases.nobody_is_not_somebody() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform public.take_keyboard(t.id(1), a.key);
  return next is(public.claim_next(m.shop, m.fence, m.secret, m.runner, array[null]::text[]), null, 'an empty name in the list of who is here');
  return next is(t.state(a.id, t.id(1)), 'dropped', 'opens the keyboard to nobody');
end $$;

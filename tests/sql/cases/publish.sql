-- The only way a book changes. A check that is wrong in one place must change nothing at all.
set search_path = tap, public;

create function cases.setup() returns void language sql as $$ select t.program(); select t.keys() $$;

-- One entry, checked with `bend` applied to a good verdict. The answer is the word of the refusal, or the state of the job.
create function t.try(a t.shop, m t.machine, c jsonb, v jsonb) returns text language plpgsql as $$
declare
  w text;
  before text := t.picture(a.id);
begin
  begin
    perform t.check(m, c, v);
    return t.publish(m, c, v) ->> 'state';
  exception when sqlstate 'PT409' then
    get stacked diagnostics w = pg_exception_detail;
    if t.picture(a.id) <> before then raise exception 'it was refused, and something moved'; end if;
    return w;
  end;
end $$;

create function cases.head_and_saved_move_together() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  r jsonb;
begin
  perform t.add(a, t.id(1), 'MARIA EXAMPLE');
  r := t.save(m);
  return next is(array[r ->> 'state', r ->> 'rev', t.head(a.id)::text], array['saved', '1', '1'], 'saved, and the head moved');
  return next is(t.value(a.id, '4', 'name'), 'MARIA EXAMPLE', 'the record is in the book');
  return next is(array[r #>> '{receipt,rev}', r #>> '{receipt,shopId}'], array['1', a.id::text], 'the database gave the revision');
  return next results_eq('select c.rev, c.parent_rev, c.kind, c.job_id from private.copies c order by 1', format('values (0, null, ''start'', null), (1, 0, ''add'', %L::uuid)', t.id(1)), 'two copies');
  return next is((select array_agg(c.job_id) from private.copy_jobs c where c.rev = 1), array[t.id(1)], 'the new one holds this job');
  return next is((select count(*)::int from private.copy_records c where c.rev = 1), 4, 'and the whole book');
  return next is((select array_agg(e.body ->> 'state' order by e.event_no) from private.state_events e), array['waiting', 'typing', 'checking', 'saved'], 'each step has its event');
  return next is((select e.body from private.state_events e where e.event_no = 4), jsonb_build_object('id', t.id(1), 'kind', 'add', 'state', 'saved', 'stateVersion', 4, 'rev', 1), 'and the event holds no name');
  return next is((select w.done_at is not null from private.wakes w), true, 'the wake is done');
end $$;

create function cases.the_phone_reads_a_receipt() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  j jsonb;
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'MARIA EXAMPLE');
  c := t.claim(m);
  v := jsonb_set(t.verdict(c), '{proof,notSeenOnScreen}', '["city"]') #- '{proof,screenReadback,city}';
  perform t.checking(m, c), t.check(m, c, v), t.publish(m, c, v);
  j := public.read_job(t.id(1), a.key);
  return next is(j - 'receipt', jsonb_build_object('id', t.id(1), 'shopId', a.id, 'rightsVersion', 1, 'kind', 'add', 'state', 'saved', 'stateVersion', 4), 'the job');
  return next is((j -> 'receipt') - 'fields', jsonb_build_object('jobId', t.id(1), 'place', 'cloud', 'kind', 'add', 'rev', 1, 'device', '', 'file', 'CVBCLIEN.DBF',
    'rowsBefore', 3, 'rowsAfter', 4, 'ms', 7420, 'changedRowKey', '4', 'hidden', '[]'::jsonb), 'exactly a ReceiptView');
  return next is((select array_agg(f ->> 'key' order by n) from jsonb_array_elements(j #> '{receipt,fields}') with ordinality x(f, n)),
    array['code', 'name', 'address', 'city', 'postcode', 'state', 'phone', 'rg', 'cic', 'birthday', 'group'], 'every box, in the order of the form');
  return next is(j #> '{receipt,fields,0}', '{"key": "code", "shown": "4", "found": "4"}', 'the number that the program picked, which nobody asked for');
  return next is(j #>> '{receipt,fields,10,asked}', 'N', 'what the form fixes is there like the others');
  return next is(j #> '{receipt,fields,1}', '{"key": "name", "asked": "MARIA EXAMPLE", "shown": "MARIA EXAMPLE", "found": "MARIA EXAMPLE"}', 'sent, seen and found');
  return next is(j #> '{receipt,fields,3}', '{"key": "city", "asked": "CAMPINAS", "found": "CAMPINAS", "notSeenOnScreen": true}', 'what the old screen could not show says so, and has no value from there');
end $$;

create function cases.publish_needs_checking() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m); v := t.verdict(c);
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v), 'PT409', 'start_checking comes first', 'straight from typing');
  return next throws_ok(format('select t.check(%L::t.machine, %L, %L)', m, c, v), 'PT409', null, 'and the checker does not look yet');
  perform t.checking(m, c);
  return next is(t.try(a, m, c, v), 'saved', 'in the right order');
end $$;

create function cases.checking_needs_a_held_job() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO');
  c := t.claim(m);
  return next throws_ok(format('select t.checking(%L::t.machine, %L)', m, c || jsonb_build_object('jobId', t.id(2))), 'PT409', null, 'a job that waits');
  return next throws_ok(format('select t.checking(%L::t.machine, %L)', m, c || '{"attempt": 2}'), 'PT409', null, 'another try');
  return next throws_ok(format('select t.checking(%L::t.machine, %L)', m, c || '{"attempt": null}'), 'PT409', null, 'no try');
  return next is(t.checking(m, c), t.checking(m, c), 'asked twice, it is the same');
end $$;

create function cases.wrong_parent_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.add(a, t.id(2), 'TWO');
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c);
  return next is(t.try(a, m, c || '{"parentRev": 0}', v), 'wrong_parent', 'an older one');
  return next is(t.try(a, m, c || '{"parentRev": null}', v), 'wrong_parent', 'none');
  return next is(t.try(a, m, c, v || '{"parentRev": 0}'), 'wrong_parent', 'the checker compared with an older one');
  return next is(t.try(a, m, c, v || jsonb_build_object('parentSha', repeat('0', 64))), 'no_check', 'or with other bytes');
end $$;

create function cases.same_publish_twice_one_revision() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
  r jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c), t.check(m, c, v);
  r := t.publish(m, c, v);
  return next is(t.publish(m, c, v), r, 'the same answer');
  return next is(array[t.head(a.id), (select count(*)::int from private.records)], array[1, 4], 'one revision, one record');
end $$;

create function cases.read_head_after_lost_reply() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
  h jsonb;
  before text;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c), t.check(m, c, v);
  before := t.picture(a.id);
  h := public.read_head(m.shop, m.fence, m.secret, m.runner, t.id(1));
  return next is(array[h ->> 'rev', h ->> 'sha', h #>> '{job,state}', h #>> '{check,sha}'], array['0', repeat('0', 64), 'checking', v ->> 'sha'], 'the answer of the checker got lost, and here it is');
  return next is(t.picture(a.id), before, 'reading moves nothing');
  perform t.publish(m, c, v);
  h := public.read_head(m.shop, m.fence, m.secret, m.runner, t.id(1));
  return next is(array[h ->> 'rev', h ->> 'sha', h ->> 'object', h #>> '{job,state}', h #>> '{job,receipt,rev}'], array['1', v ->> 'sha', v ->> 'object', 'saved', '1'], 'the answer of publish got lost, and here it is');
  return next is(public.read_head(m.shop, m.fence, m.secret, m.runner) ? 'job', false, 'without a job, only the head');
end $$;

create function cases.check_that_failed_cannot_publish() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c);
  return next is(t.check(m, c, jsonb_build_object('ok', false, 'sha', v ->> 'sha', 'reasons', '[{"code": "value"}]'::jsonb)), '{"ok": false}', 'the checker says no');
  return next is(t.try(a, m, c, v), 'checked_already', 'it cannot say yes to the same try later');
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v), 'PT409', null, 'and nothing is published');
  return next is(public.read_head(m.shop, m.fence, m.secret, m.runner, t.id(1)) -> 'failed', '[{"code": "value"}]', 'the machine can read why');
  return next throws_ok('insert into private.check_failures values (null, null, 1, 1, null, null, ''[]'')', '23502', null, 'a verdict belongs to a try');
end $$;

create function cases.check_from_older_attempt_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb; d jsonb; v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c), t.check(m, c, v);
  m := t.again(m);
  d := t.claim(m);
  return next throws_ok(format('select t.check(%L::t.machine, %L, %L)', m, c, v), 'PT409', null, 'a late verdict for the first try');
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, d, v), 'PT409', null, 'the second try has none of its own');
  return next is(t.publish(m, c, v) ->> 'state', 'checking', 'the first try hears how the job stands now');
  return next is(t.head(a.id), 0, 'and the book did not move');
end $$;

create function cases.right_receipt_wrong_file_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c), t.check(m, c, v);
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v || jsonb_build_object('sha', repeat('9', 64))), 'PT409', null, 'other files than the ones that were checked');
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v - 'sha'), 'PT409', null, 'no files');
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v - 'proof'), 'PT409', null, 'no receipt');
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, jsonb_set(v, '{proof,ms}', '1')), 'PT409', null, 'a receipt that differs in one place');
  return next is(t.head(a.id), 0, 'nothing moved');
end $$;

create function cases.machine_rows_are_ignored_checker_rows_win() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m);
  v := jsonb_set(t.verdict(c), '{records,added,0,values,code}', '"4"');
  perform t.checking(m, c), t.check(m, c, v);
  perform t.publish(m, c, jsonb_set(v, '{records,added,0,values,name}', '"EVIL"'));
  return next is(t.value(a.id, '4', 'name'), 'ONE', 'what the machine says about the rows goes nowhere');
  return next is((select p.proargnames::text ~ 'row' from pg_proc p where p.oid = 'public.publish'::regproc), false, 'publish does not even ask for it');
end $$;

-- Each line is a good verdict with one mistake in it.
create function cases.each_wrong_place_in_an_add_is_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
  b record;
begin
  perform t.add(a, t.id(1), 'MARIA EXAMPLE');
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c);
  for b in select * from (values
      ('the wrong customer in the file', '{proof,found,name}', '"OTHER"', 'bad_proof_value'), ('the wrong customer in the row', '{records,added,0,values,name}', '"OTHER"', 'bad_proof_value'),
      ('the screen shows another one', '{proof,screenReadback,name}', '"OTHER"', 'bad_proof_value'), ('other bytes', '{proof,foundBytes,name}', '"00"', 'bad_proof_value'),
      ('something else was asked', '{proof,asked,name}', '"OTHER"', 'bad_proof_asked'), ('more was asked', '{proof,asked,salary}', '"1"', 'bad_proof_asked'),
      ('the screen is not complete', '{proof,screenReadback}', '{}', 'bad_proof_screenReadback'), ('three keys, not one row', '{proof,screenRowKey}', '"3"', 'bad_proof_row_keys'),
      ('two rows more', '{proof,rowsAfter}', '5', 'bad_proof_row_count'), ('no row more', '{proof,rowsAfter}', '3', 'bad_proof_row_count'),
      ('it was not opened again', '{proof,reopenedSame}', 'false', 'bad_proof_row_count'), ('old rows moved', '{proof,oldRowsSame}', 'false', 'bad_proof_row_count'),
      ('a row is gone', '{records,deleted}', '[{"formId": "customer", "key": "1", "values": {}, "other": []}]', 'bad_proof_rows'), ('another one changed', '{records,changed}', '[{"formId": "customer", "key": "1", "values": {}, "other": []}]', 'bad_proof_rows'),
      ('no row at all', '{records,added}', '[]', 'bad_proof_rows'), ('another form', '{records,added,0,formId}', '"supplier"', 'bad_proof_rows'),
      ('another job', '{proof,jobId}', '"x"', 'bad_proof_other_job'), ('typed in a browser', '{proof,place}', '"practice"', 'bad_proof_other_job'), ('another kind', '{proof,kind}', '"edit"', 'bad_proof_other_job'),
      ('another parent', '{proof,parentRev}', '7', 'bad_proof_other_job'), ('other files', '{proof,sha}', '"x"', 'bad_proof_other_job'),
      ('another request', '{requestHash}', '"x"', 'no_check'), ('another map', '{mapVersion}', '2', 'no_check'), ('no map', '{mapVersion}', 'null', 'no_check')
    ) x(why, at, val, word) loop
    return next is(t.try(a, m, c, jsonb_set(v, b.at::text[], b.val::jsonb)), b.word, b.why);
  end loop;
  return next is(t.try(a, m, c, v), 'saved', 'and the same one without a mistake is saved');
end $$;

create function cases.older_look_alike_row_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  -- Customer 1 has exactly these values, and the machine points to it.
  perform t.add(a, t.id(1), 'ANA EXAMPLE');
  c := t.claim(m);
  v := t.verdict(c);
  v := jsonb_set(jsonb_set(v, '{records,added,0,key}', '"1"'), '{proof}', v -> 'proof' || '{"changedRowKey": "1", "fileRowKey": "1", "screenRowKey": "1"}');
  perform t.checking(m, c);
  return next is(t.try(a, m, c, v), 'bad_proof_old_row', 'it was there before');
end $$;

create function cases.both_keys_equal_but_old_row_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  -- An edit of customer 2 while the person asked for customer 1. All keys agree with each other.
  perform public.add_job(t.edit_of(a, t.id(1), '1', '{"city": "SANTOS"}'), a.key);
  c := t.claim(m); v := t.verdict(c);
  v := jsonb_set(jsonb_set(v, '{records,changed,0,key}', '"2"'), '{proof}', v -> 'proof' || '{"changedRowKey": "2", "fileRowKey": "2", "screenRowKey": "2"}');
  perform t.checking(m, c);
  return next is(t.try(a, m, c, v), 'bad_proof_other_record', 'the wrong record was changed');
end $$;

create function cases.edit_may_change_only_the_asked_row() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  perform public.add_job(t.edit_of(a, t.id(1), '1', '{"city": "SANTOS"}'), a.key);
  c := t.claim(m); v := t.verdict(c);
  perform t.checking(m, c);
  return next is(t.try(a, m, c, jsonb_set(v, '{records,changed,1}', '{"formId": "customer", "key": "2", "values": {}, "other": []}')), 'bad_proof_rows', 'two rows');
  return next is(t.try(a, m, c, jsonb_set(v, '{records,changed,0,values,phone}', '"0"')), 'bad_proof_unasked_change', 'a box that nobody asked for');
  return next is(t.try(a, m, c, v #- '{records,changed,0,values,phone}'), 'bad_proof_unasked_change', 'or that is gone');
  return next is(t.try(a, m, c, v), 'saved', 'only the city');
  return next is(array[t.value(a.id, '1', 'city'), t.value(a.id, '1', 'name'), t.value(a.id, '2', 'city')], array['SANTOS', 'ANA EXAMPLE', 'CAMPINAS'], 'and the rest is as it was');
  return next is((select array[r.rev, r.row_version] from private.records r where r.key = '1'), array[1, 2], 'with a new version');
end $$;

create function cases.unlisted_column_change_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m);
  perform t.checking(m, c);
  return next is(t.try(a, m, c, jsonb_set(t.verdict(c), '{records,added,0,other}', '["SALDO"]')), 'bad_proof_unlisted_column', 'nobody said that this column may move');
end $$;

create function cases.date_written_by_the_program_is_allowed() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
begin
  update private.form_maps f set map = jsonb_set(f.map, '{sideChanges}', (f.map -> 'sideChanges') || '[{"file": "CVBCLIEN.DBF", "kind": "date", "column": "DATALT", "note": "x"}, {"file": "OTHER.DBF", "kind": "date", "column": "DATOUT", "note": "x"}]');
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m);
  perform t.checking(m, c);
  return next is(t.try(a, m, c, jsonb_set(t.verdict(c), '{records,added,0,other}', '["DATALT", "DATOUT"]')), 'bad_proof_unlisted_column', 'a column of another file');
  return next is(t.try(a, m, c, jsonb_set(t.verdict(c), '{records,added,0,other}', '["DATALT"]')), 'saved', 'the map lists this one');
end $$;

create function cases.changed_and_changed_back_is_conflict() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  old jsonb := t.edit_of(a, t.id(3), '1', '{"state": "RJ"}');
begin
  perform public.add_job(t.edit_of(a, t.id(1), '1', '{"city": "SANTOS"}'), a.key), t.save(m);
  perform public.add_job(t.edit_of(a, t.id(2), '1', '{"city": "CAMPINAS"}'), a.key), t.save(m);
  return next is((select r.hash from private.records r where r.key = '1'), old #>> '{editsRow,seenHash}', 'it looks exactly as before');
  return next is(public.add_job(old, a.key) ->> 'state', 'conflict', 'and it is not the same any more');
end $$;

create function cases.an_edit_that_waited_too_long_is_conflict() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform public.add_job(t.edit_of(a, t.id(1), '1', '{"city": "SANTOS"}'), a.key), public.add_job(t.edit_of(a, t.id(2), '1', '{"city": "RECIFE"}'), a.key), t.add(a, t.id(3), 'THREE');
  return next is(array[t.state(a.id, t.id(1)), t.state(a.id, t.id(2))], array['waiting', 'waiting'], 'both saw the same record');
  perform t.save(m);
  return next is(t.claim(m) ->> 'jobId', t.id(3)::text, 'the machine goes on with the one after it');
  return next is((select j.state || ' ' || j.reason from private.jobs j where j.id = t.id(2)), 'conflict record_moved', 'the second edit was not typed');
  return next is((select count(*)::int from private.attempts x where x.job_id = t.id(2)), 0, 'not even tried');
end $$;

create function cases.two_shops_same_rev_number() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  b t.shop := t.guest();
  m t.machine := t.boot(a.id);
  n t.machine := t.boot(b.id);
begin
  perform t.add(a, t.id(1), 'IN A'), t.add(b, t.id(1), 'IN B'), t.save(m), t.save(n);
  return next is(array[t.head(a.id), t.head(b.id)], array[1, 1], 'both are at revision 1');
  return next is(array[t.value(a.id, '4', 'name'), t.value(b.id, '4', 'name')], array['IN A', 'IN B'], 'with a book of their own');
  return next is(public.find_records(a.id, 'customer', 'IN B', a.key), '[]', 'and nothing of the other');
  return next throws_ok(format('select t.claim(%L::t.machine)', (b.id, m.fence, m.secret, m.reservation, m.runner)::t.machine), 'PT403', null, 'the machine of a is nobody in b');
end $$;

create function cases.the_checker_gets_its_facts_from_here() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  k jsonb;
begin
  perform public.add_job(t.edit_of(a, t.id(1), '1', '{"city": "SANTOS"}'), a.key);
  c := t.claim(m);
  return next throws_ok(format('select public.check_job(%L, 1, %L, %s, %L, 1, %L)', a.id, m.secret, m.runner, t.id(1), t.checker()), 'PT409', null, 'not before the save key');
  perform t.checking(m, c);
  k := public.check_job(a.id, 1, m.secret, m.runner, t.id(1), 1, t.checker());
  return next is(k -> 'request', c -> 'request', 'the request as it was stored');
  return next is(array[k ->> 'parentRev', k ->> 'parentSha', k ->> 'parentObject', k ->> 'rowVersion'], array['0', repeat('0', 64), 'programs/sccv/start', '1'], 'the parent and the version of the record');
  return next is(k -> 'map', t.given('map'), 'the map');
  return next is(k -> 'fields', t.given('form') -> 'fields', 'and who may see what');
end $$;

create function cases.what_a_page_gets_first() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  p jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.add(a, t.id(2), 'TWO'), t.add(a, t.id(3), 'THREE'), t.save(m), t.claim(m);
  p := public.shop_picture(m.shop, m.fence, m.secret, m.runner, t.session(a)::uuid);
  return next is(array[p ->> 'headRev', p ->> 'eventNo', p ->> 'paused', p ->> 'rightsVersion'], array['1', '7', 'false', '1'], 'where the shop stands');
  return next is((select array_agg(x ->> 'state' order by n) from jsonb_array_elements(p -> 'jobs') with ordinality q(x, n)), array['saved', 'typing', 'waiting'], 'the jobs in their order');
  return next is(p #> '{jobs,0}', public.read_job(t.id(1), a.key) - 'shopId' - 'rightsVersion', 'each one as the phone reads it');
  return next throws_ok(format('select public.shop_picture(%L, %s, %L, %s, %L)', m.shop, m.fence, m.secret, m.runner, t.id(7)), 'PT410', null, 'a session that is not there gets nothing');
  perform public.end_guest_session(a.key);
  return next throws_ok(format('select public.shop_picture(%L, %s, %L, %s, %L)', m.shop, m.fence, m.secret, m.runner, t.session(a)), 'PT410', null, 'nor does one that has ended, though its line is still open');
end $$;

create function cases.a_save_keeps_what_nobody_can_find_out_later() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb; v jsonb; w text;
  days jsonb := '{"start": "20270103", "end": "20270104"}';
  raw jsonb := '{"added": [{"file": "CVBCLIEN.DBF", "rowNumber": 4, "key": "4"}], "changed": [], "deleted": []}';
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m);
  perform public.start_checking(m.shop, m.fence, m.secret, m.runner, t.id(1), 1, '["open", "fill", "save"]');
  v := t.verdict(c) || jsonb_build_object('rowChanges', raw, 'otherRows', '{"OTHER.DBF": "9f2c"}'::jsonb, 'deletedPlaces', '[{"file": "X.DBF"}]'::jsonb);
  foreach w in array array['{"start": "20270103"}', '{"start": "2027-01-03", "end": "20270103"}', '{"start": 20270103, "end": "20270103", "x": 1}', '[]', '"20270103"'] loop
    return next throws_ok(format('select public.write_check(%L, %s, %L, 1, %L, %L, %L)', m.shop, m.fence, t.id(1), v, t.checker(), w), 'PT422', null, 'days ' || w);
  end loop;
  perform public.write_check(m.shop, m.fence, t.id(1), 1, v, t.checker(), days), t.publish(m, c, v);
  return next results_eq('select runner, machine_days, steps, outcome from private.attempts', format('select 1, %L::jsonb, ''["open", "fill", "save"]''::jsonb, ''published''::text', days), 'the runner, the days of its computer and its steps');
  return next results_eq('select row_changes, records, other_rows, grew, notes from private.checks',
    format('select %L::jsonb, %L::jsonb, ''{"OTHER.DBF": "9f2c"}''::jsonb, ''{}''::jsonb, ''{"deletedPlaces": [{"file": "X.DBF"}]}''::jsonb', raw, v -> 'records'), 'the raw rows and the shown ones apart');
  return next results_eq('select program_version, map_form, map_version from private.jobs', $q$ values (1, 'customer', 1) $q$, 'and which program and which map');
  perform public.restore_copy(t.id(2), 0, 1, a.key);
  c := t.claim(m);
  return next is(array[c -> 'map', c -> 'mapVersion'], array[t.given('map'), '1'], 'a job without a form has the map of its program');
  perform t.checking(m, c);
  return next is(public.check_job(m.shop, m.fence, m.secret, m.runner, t.id(2), 1, t.checker()) -> 'map', t.given('map'), 'and so has its checker');
end $$;

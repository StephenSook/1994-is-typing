-- Taking something back: keep mine, restore and undo.
set search_path = tap, public;

create function cases.setup() returns void language sql as $$ select t.program(); select t.keys() $$;

create function t.states(shop uuid) returns text language sql stable as $$ select string_agg(j.state, ' ' order by j.seq) from private.jobs j where j.shop_id = shop $$;
create function t.names(shop uuid) returns text language sql stable as $$ select string_agg(r."values" ->> 'name', ', ' order by r.key) from private.records r where r.shop_id = shop $$;

create function cases.keep_mine_with_old_hash_asks_again() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  r private.records;
  old jsonb := t.edit_of(a, t.id(2), '1', '{"city": "RECIFE"}');
  mine text;
begin
  perform public.add_job(t.edit_of(a, t.id(1), '1', '{"city": "SANTOS"}'), a.key), t.save(m);
  return next is(public.add_job(old, a.key) ->> 'state', 'conflict', 'somebody was faster');
  mine := format('select public.keep_mine(%%L, %L, %%s, %%L, %L) ->> ''state''', t.id(2), a.key);
  return next is(public.keep_mine(t.id(3), t.id(2), 1, old #>> '{editsRow,seenHash}', a.key) ->> 'state', 'conflict', 'the version from before: ask again');
  select * into r from private.records x where x.key = '1';
  return next is(public.keep_mine(t.id(4), t.id(2), r.row_version, r.hash, a.key) ->> 'state', 'waiting', 'the version of now');
  return next is(public.keep_mine(t.id(4), t.id(2), r.row_version, r.hash, a.key) ->> 'state', 'waiting', 'sent twice, it is one job');
  return next is((select count(*)::int from private.jobs), 4, 'four in all');
  return next throws_ok(format(mine, t.id(4), 9, r.hash), 'PT409', null, 'the same number for something else');
  perform t.save(m);
  return next is(t.value(a.id, '1', 'city'), 'RECIFE', 'their own value stands');
  return next throws_ok(format(mine, t.id(5), r.row_version, 'x'), 'PT422', null, 'no version at all');
  return next throws_ok(format('select public.keep_mine(%L, %L, 1, %L, %L)', t.id(6), t.id(1), r.hash, a.key), 'PT409', null, 'an entry that is not in conflict');
  return next is((select j.request - array['id', 'editsRow'] from private.jobs j where j.id = t.id(4)), old - array['id', 'editsRow'], 'the request is the old one with another number and version');
end $$;

create function cases.staff_may_touch_only_their_own() returns setof text language plpgsql as $$
declare
  shop uuid := t.real_shop('padaria');
  a t.shop := (shop, null)::t.shop;
  m t.machine := t.boot(shop);
  w text;
begin
  perform t.sign_in('padaria-owner'), t.add(a, t.id(1), 'BY THE OWNER'), t.save(m);
  perform t.sign_in('padaria-staff'), t.add(a, t.id(2), 'BY STAFF'), t.save(m);
  return next throws_ok(format('select public.preview_undo(%L, 2)', t.id(1)), 'PT403', null, 'staff cannot take back what the owner did');
  return next lives_ok(format('select public.preview_undo(%L, 2)', t.id(2)), 'but what they did themselves');
  foreach w in array array[format('restore_copy(%L, 0, 2)', t.id(3)), 'pause_line(''lunch'')', 'resume_line()', format('close_job(%L)', t.id(1))] loop
    return next throws_ok('select public.' || w, 'PT403', null, w);
  end loop;
  perform t.sign_in('padaria-owner');
  return next lives_ok(format('select public.preview_undo(%L, 2)', t.id(2)), 'the owner may take back both');
  perform t.sign_in(null);
  return next throws_ok('select public.pause_line(''x'')', 'PT401', null, 'and nobody means nobody');
end $$;

-- ---------- restore ----------

create function cases.restore_marks_later_jobs_undone() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  r jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.add(a, t.id(2), 'TWO'), t.save(m), t.add(a, t.id(3), 'THREE'), t.save(m);
  r := t.restore(a, m, t.id(4), 1);
  return next is(array[r ->> 'state', r ->> 'rev', r #>> '{receipt,sameAsRev}'], array['saved', '4', '1'], 'the restore is a new revision');
  return next is(t.states(a.id), 'saved undone undone saved', 'what the copy lacks is taken back, and the restore does not undo itself');
  return next is(t.names(a.id), 'ANA EXAMPLE, BRUNO EXAMPLE, CARLA EXAMPLE, ONE', 'the book of revision 1');
  return next is((select c.sha from private.copies c where c.rev = 4), (select c.sha from private.copies c where c.rev = 1), 'byte for byte');
  return next is((select array_agg(c.job_id order by c.job_id) from private.copy_jobs c where c.rev = 4), array[t.id(1), t.id(4)], 'the jobs that are in it');
  return next is((select j.superseded_by_rev from private.jobs j where j.id = t.id(2)), 4, 'each knows which revision took it out');
  return next is(public.read_job(t.id(2), a.key) #>> '{receipt,rev}', '2', 'and the receipt stays, as history');
end $$;

create function cases.restore_sends_state_events() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  n integer;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.add(a, t.id(2), 'TWO'), t.save(m);
  select s.last_event into n from private.shops s where s.id = a.id;
  perform t.restore(a, m, t.id(3), 0);
  return next is((select array_agg((e.body ->> 'state') || ' ' || right(e.body ->> 'id', 1) || ' ' || (e.body ->> 'rev') order by e.event_no) from private.state_events e where e.event_no > n),
    array['waiting 3 2', 'typing 3 2', 'checking 3 2', 'undone 1 3', 'undone 2 3', 'saved 3 3'], 'one event for each job that moved');
  return next is((select count(*) from private.state_events e), (select s.last_event::bigint from private.shops s where s.id = a.id), 'and no gap in the numbers');
end $$;

create function cases.restore_preserves_waiting_jobs() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), public.restore_copy(t.id(2), 0, 1, a.key), t.add(a, t.id(3), 'WAITS'), t.add(a, t.id(4), 'WAITS TOO');
  perform t.finish(m, c, t.bulk(c, c #>> '{target,sha}', t.rows(), '{"sameAsRev": 0}')) from t.claim(m) c;
  return next is(t.states(a.id), 'undone saved waiting waiting', 'they stay in the line');
  perform t.save(m);
  return next is(t.names(a.id), 'ANA EXAMPLE, BRUNO EXAMPLE, CARLA EXAMPLE, WAITS', 'and come into the new book');
end $$;

create function cases.queued_restore_refuses_newer_head() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.add(a, t.id(2), 'A SALE BEFORE IT');
  return next is(public.restore_copy(t.id(3), 0, 1, a.key) ->> 'state', 'waiting', 'the head is still the one the person saw');
  perform t.save(m);
  return next is(t.claim(m), null, 'when it is its turn there is another book');
  return next is(public.read_job(t.id(3), a.key) ->> 'reason', 'book_moved', 'so it asks again');
  return next is(public.restore_copy(t.id(4), 0, 1, a.key) ->> 'state', 'conflict', 'and one that comes too late is told at once');
  return next is(t.states(a.id), 'saved saved conflict conflict', 'no sale is gone');
end $$;

create function cases.restore_then_old_parent_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.restore(a, m, t.id(2), 0), t.add(a, t.id(3), 'THREE');
  c := t.claim(m); v := t.verdict(c || '{"parentRev": 0}');
  perform t.checking(m, c);
  return next is((select x.sha from private.copies x where x.rev = 0), c ->> 'parentSha', 'revision 0 and 2 have the same bytes');
  return next throws_ok(format('select t.check(%L::t.machine, %L, %L)', m, c, v), 'PT409', null, 'and are not the same revision');
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c || '{"parentRev": 0}', v), 'PT409', null, 'also not for publish');
end $$;

create function cases.publish_retry_after_restore_gives_present_state() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
  r jsonb;
begin
  perform t.add(a, t.id(1), 'ONE');
  c := t.claim(m); v := t.verdict(c);
  perform t.finish(m, c, v), t.restore(a, m, t.id(2), 0);
  r := t.publish(m, c, v);
  return next is(array[r ->> 'state', r ->> 'rev', t.head(a.id)::text], array['undone', '2', '2'], 'the job as it is now, and nothing is written');
end $$;

create function cases.retry_after_restore_does_not_type() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.restore(a, m, t.id(2), 0);
  return next is(t.add(a, t.id(1), 'ONE') ->> 'state', 'undone', 'the phone sends it again and hears that it was taken back');
  return next is(t.claim(m), null, 'nobody types it');
end $$;

create function cases.lost_restore_reply_does_not_remove_a_new_sale() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
  v jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), public.restore_copy(t.id(2), 0, 1, a.key);
  c := t.claim(m); v := t.bulk(c, c #>> '{target,sha}', t.rows(), '{"sameAsRev": 0}');
  perform t.finish(m, c, v), t.add(a, t.id(3), 'A NEW SALE'), t.save(m);
  return next is(t.publish(m, c, v) ->> 'state', 'saved', 'the machine asks again');
  return next is(public.restore_copy(t.id(2), 0, 1, a.key) ->> 'state', 'saved', 'the phone asks again');
  return next is(t.names(a.id), 'ANA EXAMPLE, BRUNO EXAMPLE, CARLA EXAMPLE, A NEW SALE', 'the new sale is there');
  return next is(t.claim(m), null, 'and nothing is in the line');
end $$;

create function cases.restore_rebuilds_search_and_private() returns setof text language plpgsql as $$
declare
  shop uuid;
  a t.shop;
  m t.machine;
begin
  update private.forms f set form = jsonb_set(f.form, array['fields', x.n::text], x.f || '{"hiddenFor": ["staff"]}')
    from (select n - 1 as n, e as f from jsonb_array_elements(t.given('form') -> 'fields') with ordinality q(e, n) where e ->> 'key' = 'phone') x;
  shop := t.real_shop('padaria');
  a := (shop, null)::t.shop;
  m := t.boot(shop);
  perform t.sign_in('padaria-owner');
  perform public.add_job(t.edit_of(a, t.id(1), '1', '{"phone": "999", "city": "SANTOS"}')), t.save(m);
  return next is((select p."values" from private.record_private p where p.key = '1'), '{"phone": "999"}', 'the hidden value is apart');
  return next is(public.find_records(shop, 'customer', 'SANTOS') #>> '{0,values,phone}', '999', 'the owner finds the new one');
  perform t.restore(a, m, t.id(2), 0);
  return next is((select p."values" from private.record_private p where p.key = '1'), '{"phone": "00195550101"}', 'the hidden value came back too');
  return next is(public.find_records(shop, 'customer', 'SANTOS'), '[]', 'a search finds what stands in the book');
  return next is((select array[r.row_version, r.rev] from private.records r where r.key = '1'), array[3, 2], 'with a version it never had');
  return next is((select array[r.row_version, r.rev] from private.records r where r.key = '2'), array[1, 0], 'a record that did not differ is not touched');
end $$;

create function cases.edit_opened_before_restore_is_conflict() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  first jsonb := t.edit_of(a, t.id(2), '1', '{"state": "RJ"}');
begin
  perform public.add_job(t.edit_of(a, t.id(1), '1', '{"city": "SANTOS"}'), a.key), t.save(m), t.restore(a, m, t.id(3), 0);
  return next is((select r.hash from private.records r where r.key = '1'), first #>> '{editsRow,seenHash}', 'the record looks as it did at first');
  return next is(public.add_job(first, a.key) ->> 'state', 'conflict', 'and an edit from that time cannot slip through');
end $$;

create function cases.wrong_restore_is_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.add(a, t.id(2), 'TWO'), t.save(m);
  return next throws_ok(format('select public.restore_copy(%L, 2, 2, %L)', t.id(3), a.key), 'PT422', null, 'the present one is no older copy');
  return next throws_ok(format('select public.restore_copy(%L, null, 2, %L)', t.id(3), a.key), 'PT422', null, 'none');
  return next throws_ok(format('select public.restore_copy(%L, 0, null, %L)', t.id(3), a.key), 'PT422', null, 'without the head that the person saw');
  perform public.restore_copy(t.id(3), 0, 2, a.key);
  c := t.claim(m);
  perform t.checking(m, c), t.check(m, c, t.bulk(c, repeat('0', 64), t.rows(), '{"sameAsRev": 1}'));
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, t.bulk(c, repeat('0', 64), t.rows(), '{"sameAsRev": 1}')), 'PT409', null, 'another copy than the one that was asked for');
  m := t.again(m);
  c := t.claim(m);
  perform t.check(m, c, t.bulk(c, repeat('7', 64), t.rows(), '{"sameAsRev": 0}'));
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, t.bulk(c, repeat('7', 64), t.rows(), '{"sameAsRev": 0}')), 'PT409', null, 'other bytes than those of the copy');
  return next is(t.head(a.id), 2, 'nothing moved');
end $$;

-- ---------- undo ----------

create function cases.undo_takes_one_entry_back() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  p jsonb;
  r jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.add(a, t.id(2), 'TWO'), t.save(m);
  return next is(public.preview_undo(t.id(1), 2, a.key), null, 'the machine has to make it first');
  return next is(private.has_work(a.id), true, 'and has something to do');
  p := t.preview(a, m, t.id(1));
  return next is(array[p ->> 'targetJobId', p ->> 'expectedHead', p ->> 'laterJobs', p #>> '{gone,0,key}'], array[t.id(1)::text, '2', '1', '4'], 'what would go, and what stays');
  r := t.undo(a, m, t.id(3), t.id(1));
  return next is(array[r ->> 'state', r #>> '{receipt,goneRowKey}'], array['saved', '4'], 'the undo is saved');
  return next is(t.states(a.id), 'undone saved saved', 'the first add is taken back, the second one stays');
  return next is(t.names(a.id), 'ANA EXAMPLE, BRUNO EXAMPLE, CARLA EXAMPLE, TWO', 'so do its records');
  return next throws_ok(format('select public.preview_undo(%L, 3, %L)', t.id(1), a.key), 'PT409', null, 'it cannot be taken back twice');
end $$;

create function cases.undo_of_an_edit_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform public.add_job(t.edit_of(a, t.id(1), '1', '{"city": "SANTOS"}'), a.key), t.save(m), t.add(a, t.id(2), 'WAITS');
  return next throws_ok(format('select public.preview_undo(%L, 1, %L)', t.id(1), a.key), 'PT409', null, 'only an add');
  return next throws_ok(format('select public.preview_undo(%L, 1, %L)', t.id(2), a.key), 'PT409', null, 'that is saved');
  return next throws_ok(format('select public.preview_undo(%L, 1, %L)', t.id(9), a.key), 'PT422', null, 'and that is there');
end $$;

create function cases.undo_with_later_edit_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m);
  perform public.add_job(t.edit_of(a, t.id(2), '4', '{"city": "SANTOS"}'), a.key), t.save(m);
  return next throws_ok(format('select public.preview_undo(%L, 2, %L)', t.id(1), a.key), 'PT409', null, 'somebody changed that record later');
  perform t.restore(a, m, t.id(3), 1);
  return next lives_ok(format('select public.preview_undo(%L, 3, %L)', t.id(1), a.key), 'after a restore that edit is not in the book any more');
end $$;

create function cases.undo_with_moved_head_is_conflict() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  p jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m);
  p := t.preview(a, m, t.id(1));
  perform t.add(a, t.id(2), 'FASTER');
  return next is(public.request_undo(t.id(3), (p ->> 'previewId')::uuid, a.key) ->> 'state', 'waiting', 'yes to what they saw');
  perform t.save(m);
  return next is(t.claim(m), null, 'the book has moved before its turn');
  return next is(t.states(a.id), 'saved saved conflict', 'nothing is taken back');
  return next is(public.request_undo(t.id(4), (p ->> 'previewId')::uuid, a.key) ->> 'state', 'conflict', 'and the old preview is worth nothing any more');
  return next throws_ok(format('select public.preview_undo(%L, 1, %L)', t.id(1), a.key), 'PT409', null, 'a new one needs the new head');
end $$;

create function cases.undo_without_seen_preview_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  b t.shop := t.guest();
  m t.machine := t.boot(a.id);
  v uuid;
  ask text;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), public.preview_undo(t.id(1), 1, a.key);
  select p.id into v from private.previews p;
  ask := format('select public.request_undo(%L, %%L, %%L)', t.id(2));
  return next throws_ok(format(ask, t.id(9), a.key), 'PT409', null, 'a preview that is not there');
  return next throws_ok(format(ask, v, a.key), 'PT409', null, 'one that is still being made');
  perform public.preview_made(m.shop, m.fence, m.secret, m.runner, v, jsonb_build_object('sha', repeat('5', 64), 'object', 'x', 'diff', '{"deleted": []}'::jsonb));
  return next throws_ok(format(ask, v, a.key), 'PT409', null, 'one that nobody has looked at');
  perform public.preview_undo(t.id(1), 1, a.key);
  return next throws_ok(format(ask, v, b.key), 'PT409', null, 'one of another shop');
  update private.previews p set ends_at = now() - interval '1 second';
  return next throws_ok(format(ask, v, a.key), 'PT409', null, 'one that is over');
  update private.previews p set ends_at = now() + interval '1 minute';
  return next is(public.request_undo(t.id(2), v, a.key) ->> 'state', 'waiting', 'the right one');
end $$;

create function cases.only_the_files_of_the_preview_can_be_published() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  p jsonb; c jsonb; v jsonb;
  b record;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.add(a, t.id(2), 'TWO'), t.save(m);
  p := t.preview(a, m, t.id(1));
  perform public.request_undo(t.id(3), (p ->> 'previewId')::uuid, a.key);
  for b in select * from (values ('other files', null), ('another row is gone', t.rows(deleted => jsonb_build_array(t.row('5')))), ('two are gone', t.rows(deleted => jsonb_build_array(t.row('4'), t.row('5')))),
      ('something else changed too', t.rows(deleted => jsonb_build_array(t.row('4')), changed => jsonb_build_array(t.row('1')))), ('nothing is gone', t.rows())) x(why, rows) loop
    m := t.again(m);
    c := t.claim(m);
    v := t.undo_verdict(c, '4');
    if b.rows is null then v := t.bulk(c, repeat('8', 64), v -> 'records', '{"goneRowKey": "4", "laterJobsSame": true}'); else v := v || jsonb_build_object('records', b.rows); end if;
    perform t.checking(m, c), t.check(m, c, v);
    return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v), 'PT409', 'this check does not prove this entry', b.why);
  end loop;
  return next is(t.head(a.id), 2, 'nothing moved');
end $$;

create function cases.restore_before_undo_makes_job_saved_again() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.undo(a, m, t.id(2), t.id(1));
  return next is(t.states(a.id), 'undone saved', 'taken back');
  perform t.restore(a, m, t.id(3), 1);
  return next is(t.states(a.id), 'saved undone saved', 'the copy from before the undo holds the add and not the undo');
  return next is(t.names(a.id), 'ANA EXAMPLE, BRUNO EXAMPLE, CARLA EXAMPLE, ONE', 'and the record is back');
  return next is(public.read_job(t.id(1), a.key) #>> '{receipt,rev}', '1', 'with its own receipt');
  return next is((select array[r.row_version, r.rev] from private.records r where r.key = '4'), array[2, 3], 'and a new version');
  return next is((select j.superseded_by_rev from private.jobs j where j.id = t.id(1)), null, 'nothing has taken it out');
end $$;

create function cases.undone_add_stays_undone_after_restore() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), t.undo(a, m, t.id(2), t.id(1)), t.add(a, t.id(3), 'THREE'), t.save(m);
  perform t.restore(a, m, t.id(4), 2);
  return next is(t.states(a.id), 'undone saved undone saved', 'the copy after the undo does not hold it');
  return next is((select j.state_version from private.jobs j where j.id = t.id(1)), 5, 'and it was not touched');
end $$;

create function cases.a_preview_that_cannot_be_made_says_why() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m), public.preview_undo(t.id(1), 1, a.key);
  perform public.preview_made(m.shop, m.fence, m.secret, m.runner, (public.next_preview(m.shop, m.fence, m.secret, m.runner) ->> 'previewId')::uuid, '{"reason": "step 3 cannot be done again"}');
  return next throws_ok(format('select public.preview_undo(%L, 1, %L)', t.id(1), a.key), 'PT409', 'step 3 cannot be done again', 'the step has a name');
  return next is(public.next_preview(m.shop, m.fence, m.secret, m.runner), null, 'and it is not tried for ever');
end $$;

-- The person at the old keyboard, and what only an owner does.
set search_path = tap, public;

create function cases.setup() returns void language sql as $$ select t.program(); select t.keys() $$;

create function cases.desk_work_becomes_a_revision() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb; r jsonb;
begin
  perform public.take_keyboard(t.id(1), a.key);
  c := t.claim_here(m, a);
  return next is(array[c ->> 'kind', c ->> 'lease', c #>> '{request,sessionId}'], array['desk', '1', t.session(a)], 'the turn comes with a lease');
  return next is((public.renew_keyboard(m.shop, m.fence, m.secret, m.runner, t.id(1), 1, 1) ->> 'until') >= (c ->> 'until'), true, 'which goes on while the person is there');
  return next throws_ok(format('select public.renew_keyboard(%L, %s, %L, %s, %L, 1, 2)', m.shop, m.fence, m.secret, m.runner, t.id(1)), 'PT409', null, 'another lease');
  r := t.finish(m, c, t.desk_verdict(c, t.rows(added => jsonb_build_array(t.row('4', t.vals('BY HAND'))), deleted => jsonb_build_array(t.row('2')))));
  return next is(array[r ->> 'state', r #>> '{receipt,changedRowKeys}'], array['saved', '["4", "2"]'], 'saved, with every row that changed');
  return next is(array[t.value(a.id, '4', 'name'), t.value(a.id, '2', 'name')], array['BY HAND', null], 'and the book follows');
end $$;

create function cases.desk_change_without_keyboard_refused() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb; v jsonb;
begin
  perform public.take_keyboard(t.id(1), a.key);
  c := t.claim_here(m, a); v := t.desk_verdict(c, t.rows(changed => jsonb_build_array(t.row('1', t.vals('CHANGED')))));
  perform t.checking(m, c), t.check(m, c, v);
  update private.keyboards b set holder_session = 'somebody-else';
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v), 'PT409', 'this check does not prove this entry', 'somebody else had it');
  update private.keyboards b set holder_session = t.session(a), given_back_at = null;
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v), 'PT409', 'this check does not prove this entry', 'it was not given back');
  delete from private.keyboards;
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v), 'PT409', 'this check does not prove this entry', 'nobody had it');
  return next is(array[t.head(a.id)::text, t.value(a.id, '1', 'name')], array['0', 'ANA EXAMPLE'], 'nothing moved');
end $$;

create function cases.desk_receipt_names_every_row() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb; v jsonb;
begin
  perform public.take_keyboard(t.id(1), a.key);
  c := t.claim_here(m, a);
  v := jsonb_set(t.desk_verdict(c, t.rows(changed => jsonb_build_array(t.row('1', t.vals('CHANGED')), t.row('2', t.vals('TOO'))))), '{proof,changedRowKeys}', '["1"]');
  perform t.checking(m, c), t.check(m, c, v);
  return next throws_ok(format('select t.publish(%L::t.machine, %L, %L)', m, c, v), 'PT409', 'this check does not prove this entry', 'one of them is missing');
end $$;

create function cases.expired_lease_publishes_nothing() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
begin
  perform public.take_keyboard(t.id(1), a.key);
  c := t.claim_here(m, a);
  update private.keyboards b set until = now() - interval '1 second';
  return next throws_ok(format('select public.renew_keyboard(%L, %s, %L, %s, %L, 1, 1)', m.shop, m.fence, m.secret, m.runner, t.id(1)), 'PT409', null, 'it cannot come back');
  return next is(t.checking(m, c) - 'stateVersion', jsonb_build_object('jobId', t.id(1), 'kind', 'desk', 'state', 'unsure', 'reason', 'lease_over', 'attempt', 1), 'the work ends as unsure');
  return next throws_ok(format('select t.check(%L::t.machine, %L, %L)', m, c, t.desk_verdict(c, t.rows())), 'PT409', null, 'nobody checks it');
  return next is(t.publish(m, c, t.desk_verdict(c, t.rows())) ->> 'state', 'unsure', 'and nothing is published later');
  return next is(t.head(a.id), 0, 'the book did not move');
end $$;

create function cases.expired_lease_frees_the_line() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  c jsonb;
begin
  perform public.take_keyboard(t.id(1), a.key), t.add(a, t.id(2), 'WAITS'), t.claim_here(m, a);
  c := t.claim_here(m, a);
  return next is(array[c ->> 'jobId', c ->> 'lease', c ->> 'attempt'], array[t.id(1)::text, '1', '1'], 'the answer got lost: the same lease and the same try');
  update private.keyboards b set until = now() - interval '1 second';
  return next is(t.checking(m, c) ->> 'state', 'unsure', 'what comes back after the lease is not looked at');
  return next is(t.claim(m) ->> 'jobId', t.id(2)::text, 'when the lease is over, the next one goes');
  return next is(public.read_job(t.id(1), a.key) ->> 'reason', 'lease_over', 'and the desk work is unsure');
end $$;

create function cases.new_runner_never_types_desk_work_again() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform public.take_keyboard(t.id(1), a.key), t.add(a, t.id(2), 'WAITS'), t.claim_here(m, a);
  m := t.again(m);
  return next is(t.claim_here(m, a) ->> 'jobId', t.id(2)::text, 'the lease still runs, but the keys of the person are gone');
  return next is(public.read_job(t.id(1), a.key) ->> 'reason', 'typing_lost', 'and we say so');
end $$;

create function cases.lost_machine_ends_desk_work_as_unsure() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform public.take_keyboard(t.id(1), a.key), t.claim_here(m, a), t.lose(m);
  m := t.boot(a.id);
  return next is(t.claim_here(m, a), null, 'nobody can type again what a person typed');
  return next is(t.state(a.id, t.id(1)), 'unsure', 'and we say so');
end $$;

create function cases.desk_job_of_gone_person_is_dropped() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform public.take_keyboard(t.id(1), a.key), t.add(a, t.id(2), 'WAITS');
  return next is(t.claim(m) ->> 'jobId', t.id(2)::text, 'the person has left, so the line goes on');
  return next is(public.read_job(t.id(1), a.key) - 'stateVersion', jsonb_build_object('id', t.id(1), 'shopId', a.id, 'rightsVersion', 1, 'kind', 'desk', 'state', 'dropped', 'reason', 'person_gone'), 'and nothing was typed');
  return next is((select count(*)::int from private.keyboards), 0, 'nobody got the keyboard');
end $$;

create function cases.desk_change_after_the_question_asks_again() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  p jsonb;
begin
  perform t.add(a, t.id(1), 'ONE'), t.save(m);
  p := t.preview(a, m, t.id(1));
  perform t.desk(a, m, t.id(2), t.rows(changed => jsonb_build_array(t.row('2', t.vals('BY HAND')))));
  return next is(public.request_undo(t.id(3), (p ->> 'previewId')::uuid, a.key) ->> 'reason', 'book_moved', 'the question was about another book');
  return next is((t.preview(a, m, t.id(1)) ->> 'previewId') <> (p ->> 'previewId'), true, 'so there is a new question');
  perform t.desk(a, m, t.id(4), t.rows(changed => jsonb_build_array(t.row('4', t.vals('ONE BY HAND')))));
  return next throws_ok(format('select public.preview_undo(%L, 3, %L)', t.id(1), a.key), 'PT409', null, 'and none at all when the desk touched that very record');
end $$;

create function cases.deleted_and_remade_is_conflict() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  old jsonb := t.edit_of(a, t.id(3), '2', '{"city": "SANTOS"}');
begin
  perform t.desk(a, m, t.id(1), t.rows(deleted => jsonb_build_array(t.row('2'))));
  return next is(public.add_job(jsonb_set(old, '{id}', to_jsonb(t.id(4))), a.key) ->> 'state', 'conflict', 'it is gone');
  perform t.desk(a, m, t.id(2), t.rows(added => jsonb_build_array(t.row('2', t.vals('BRUNO EXAMPLE') || '{"group": "N"}'))));
  return next is((select r.hash from private.records r where r.key = '2'), old #>> '{editsRow,seenHash}', 'made again with the same words');
  return next is(public.add_job(old, a.key) ->> 'state', 'conflict', 'and it is another record');
end $$;

create function cases.two_records_in_one_copy() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
begin
  perform t.desk(a, m, t.id(1), t.rows(changed => jsonb_build_array(t.row('1', t.vals('FIRST')), t.row('3', t.vals('THIRD')))));
  return next is((select array_agg((c."values" ->> 'name') || ' ' || c.changed_rev order by c.key) from private.copy_records c where c.rev = 1), array['FIRST 1', 'BRUNO EXAMPLE 0', 'THIRD 1'], 'one revision holds both');
end $$;

create function cases.keyboard_only_for_who_may_see_everything() returns setof text language plpgsql as $$
declare
  shop uuid := t.real_shop('padaria');
begin
  update private.forms f set form = jsonb_set(f.form, '{fields,0,hiddenFor}', '["staff"]');
  perform t.sign_in('padaria-staff');
  return next throws_ok(format('select public.take_keyboard(%L)', t.id(1)), 'PT403', null, 'the old screen would show it');
  perform t.sign_in('padaria-owner');
  return next is(public.take_keyboard(t.id(1)) ->> 'state', 'waiting', 'the owner may');
  return next is(public.take_keyboard(t.id(1)) ->> 'state', 'waiting', 'twice is one job');
  return next is((select j.request ->> 'sessionId' from private.jobs j), public.may_open(shop) ->> 'session', 'the door names the same session as the job');
  return next throws_ok('select public.take_keyboard(null)', 'PT422', null, 'a number is needed');
end $$;

create function cases.resume_wakes_the_line() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
begin
  perform t.add(a, t.id(1), 'ONE'), public.pause_line(' closed for lunch ', a.key);
  return next is((select s.paused_reason from private.shops s where s.id = a.id), 'closed for lunch', 'paused');
  return next is(public.resume_line(a.key), '{"paused": false, "work": true}', 'there is work');
  return next is((select w.done_at from private.wakes w), null, 'and its wake is still open');
  return next throws_ok(format('select public.pause_line(''  '', %L)', a.key), 'PT422', null, 'a pause has a reason');
end $$;

create function cases.closing_a_question_changes_no_book() returns setof text language plpgsql as $$
declare
  a t.shop := t.guest();
  m t.machine := t.boot(a.id);
  before text;
begin
  perform t.add(a, t.id(1), 'ONE'), t.claim(m);
  return next throws_ok(format('select public.close_job(%L, %L)', t.id(1), a.key), 'PT422', null, 'it is still being typed');
  perform public.give_up(m.shop, m.fence, m.secret, m.runner, t.id(1), 1, 'unsure', 'strange_screen');
  return next is(public.close_job(t.id(1), a.key) ->> 'state', 'unsure', 'closed, and the state still says what happened');
  return next isnt((select j.closed_at from private.jobs j), null, 'with the time');
  return next is(t.head(a.id), 0, 'no book moved');
end $$;

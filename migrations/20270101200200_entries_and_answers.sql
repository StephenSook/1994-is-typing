-- What an entry holds when it comes in, and what every answer with a job says.
-- From "Who sends what in a new record", "The key of a record in a receipt" and "Units and starting points" in docs/plan/CONTRACT.md.

drop function private.fields_of(text, text, integer);
-- The boxes of one form, in their order. `is_key`: the number of the record. `picked`: the program finds it for a new one. `fixed`: what the database writes into it.
create function private.fields_of(of_program text, of_form text, of_version integer)
returns table (n bigint, key text, col text, required boolean, max_bytes integer, choices jsonb, hidden_for jsonb, is_key boolean, picked boolean, fixed text)
language sql stable set search_path = '' as $$
  select x.n, x.f ->> 'key', x.f #>> '{box,column}', (x.f #>> '{box,required}')::boolean, (x.f #>> '{box,maxBytes}')::integer, x.f #> '{box,choices}', x.f -> 'hiddenFor',
         x.f #>> '{box,column}' = m.map ->> 'keyColumn', coalesce(x.f ->> 'key' = o.form #>> '{rowKey,box}' and o.form #> '{rowKey,picked}' = 'true', false), x.f ->> 'fixed'
    from private.forms o
    join private.form_maps m using (program_id, form_id, version)
    cross join lateral jsonb_array_elements(o.form -> 'fields') with ordinality x(f, n)
   where o.program_id = of_program and o.form_id = of_form and o.version = of_version
$$;

-- Our own seed calls this, through the owner's login. `start` is {sha, object, objectVersion, records: [{formId, key, values}]}.
-- The same thing twice changes nothing. Another thing under the same version is refused.
create or replace function private.put_program(manifest jsonb, form jsonb, map jsonb, start jsonb) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_program text := manifest ->> 'id';
  v_form text := form ->> 'id';
  v_version integer := (form ->> 'version')::integer;
begin
  if form ->> 'programId' is distinct from v_program or map ->> 'programId' is distinct from v_program
     or map ->> 'formId' is distinct from v_form or (map ->> 'version')::integer is distinct from v_version then
    raise exception 'the manifest, the form and the map do not belong together';
  end if;
  -- Without these nobody can say which record a receipt is about.
  if form ->> 'file' is distinct from map ->> 'file' or jsonb_typeof(form #> '{rowKey,picked}') is distinct from 'boolean'
     or exists (select from jsonb_array_elements(form -> 'fields') f where f ->> 'key' = form #>> '{rowKey,box}' and (f -> 'hiddenFor' <> '[]' or f ? 'fixed')) then
    raise exception 'the form does not say which file it changes and who fills the key';
  end if;
  insert into private.programs as p (id, version, manifest, start_sha, start_object, start_object_version)
  values (v_program, (manifest ->> 'version')::integer, manifest, start ->> 'sha', start ->> 'object', start ->> 'objectVersion')
  on conflict on constraint programs_pkey do nothing;
  if not exists (select from private.programs p where p.id = v_program and p.manifest = put_program.manifest and p.start_sha = start ->> 'sha') then
    raise exception 'program % is here already, with other files', v_program;
  end if;
  insert into private.forms values (v_program, v_form, v_version, form) on conflict on constraint forms_pkey do nothing;
  insert into private.form_maps values (v_program, v_form, v_version, map) on conflict on constraint form_maps_pkey do nothing;
  if not exists (select from private.forms f join private.form_maps m using (program_id, form_id, version)
                  where f.program_id = v_program and f.form_id = v_form and f.version = v_version
                    and f.form = put_program.form and m.map = put_program.map) then
    raise exception 'form % version % is here already, and it is another one', v_form, v_version;
  end if;
  -- The first form that comes in also serves the jobs that have none: a visit at the desk, a restore, an import.
  update private.programs p set checker_form = v_form, checker_map_version = v_version where p.id = v_program and p.checker_form is null;
  insert into private.start_records (program_id, form_id, key, "values")
  select v_program, r ->> 'formId', r ->> 'key', r -> 'values' from jsonb_array_elements(start -> 'records') r
  on conflict on constraint start_records_pkey do nothing;
end $$;

-- The page checks the same. A changed page can send anything.
create or replace function private.check_values(program text, form text, form_version integer, who text, vals jsonb, whole boolean) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_text jsonb;
  v_letters text;
  f record;
begin
  select o.form -> 'text' into v_text from private.forms o where o.program_id = program and o.form_id = check_values.form and o.version = form_version;
  if not found or jsonb_typeof(vals) is distinct from 'object' then
    perform private.refuse(422, 'not_an_entry', 'this shop has no such form');
  end if;
  -- The same words for a field that does not exist and for one this role may not know about.
  if vals = '{}' or exists (
       select from jsonb_object_keys(vals) k(key)
        where k.key not in (select s from private.seen_keys(program, form, who) s) or k.key not in (select n.key from private.fields_of(program, form, form_version) n)) then
    perform private.refuse(422, 'no_such_field', 'this form has no such field');
  end if;
  if exists (select from private.fields_of(program, form, form_version) n where vals ? n.key and (n.picked or n.fixed is not null)) then
    perform private.refuse(422, 'not_yours_to_fill', 'nobody sends this field: the program or the shop fills it');
  end if;
  -- While one of the three letter tables has no proof, only plain letters go in.
  v_letters := v_text ->> 'provenLetters';
  if 'none' in (v_text #>> '{input,proof}', v_text #>> '{screen,proof}', v_text #>> '{storage,proof}') then
    v_letters := regexp_replace(v_letters, '[^A-Za-z0-9 ]', '', 'g');
  end if;
  for f in select n.* from private.fields_of(program, form, form_version) n order by n.n loop
    if vals ? f.key then
      if jsonb_typeof(vals -> f.key) <> 'string' or length(vals ->> f.key) > f.max_bytes
         or (f.required and btrim(vals ->> f.key) = '')
         or (f.choices is not null and vals ->> f.key <> '' and not f.choices ? (vals ->> f.key))
         or exists (select from regexp_split_to_table(vals ->> f.key, '') c where strpos(v_letters, c) = 0) then
        perform private.refuse(422, 'bad_value', 'the program cannot take what is in this field: ' || f.key);
      end if;
    elsif whole and not f.picked and f.fixed is null and f.key in (select private.seen_keys(program, form, who)) then
      -- An empty box is sent as "", so a missing one is a mistake.
      perform private.refuse(422, 'missing_field', 'a field is missing');
    end if;
  end loop;
end $$;

-- A new record with each box but the number that the program picks. What is missing here is fixed, or hidden from the sender: `check_values` has looked.
create function private.filled(program text, form text, form_version integer, vals jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select vals || coalesce(jsonb_object_agg(f.key, coalesce(f.fixed, '')) filter (where not f.picked and not vals ? f.key), '{}') from private.fields_of(program, form, form_version) f
$$;

-- ---------- what goes out ----------

-- ReceiptView of the contract. Never used as proof.
-- `hidden`: the boxes of this entry that this role may not see. `restricted`: an edit changed one of them.
create or replace function private.receipt_view(j private.jobs, who text) returns jsonb
language sql stable set search_path = '' as $$
  with f as (
    select f.n, f.key, f.picked, j.receipt -> 'asked' ? f.key as was_asked, f.key in (select private.seen_keys(s.program_id, j.form_id, who)) as seen
      from private.shops s cross join lateral private.fields_of(s.program_id, j.form_id, j.map_version) f where s.id = j.shop_id and j.kind in ('add', 'edit'))
  select jsonb_strip_nulls(jsonb_build_object(
      'jobId', j.id, 'place', j.receipt ->> 'place', 'kind', j.kind, 'rev', j.receipt -> 'rev', 'device', j.device_name,
      'file', j.receipt -> 'file', 'rowsBefore', j.receipt -> 'rowsBefore', 'rowsAfter', j.receipt -> 'rowsAfter', 'ms', j.receipt -> 'ms',
      'changedRowKey', case when j.kind in ('add', 'edit') then j.receipt -> 'changedRowKey' end,
      'targetJobId', case when j.kind = 'undo' then j.request -> 'targetJobId' end,
      'goneRowKey', case when j.kind = 'undo' then j.receipt -> 'goneRowKey' end,
      'laterJobsSame', case when j.kind = 'undo' then j.receipt -> 'laterJobsSame' end,
      'sameAsRev', case when j.kind = 'restore' then j.receipt -> 'sameAsRev' end,
      'restricted', case when j.kind = 'edit' and exists (select from f where f.was_asked and not f.seen) then true end,
      'fields', (select coalesce(jsonb_agg(
          case when f.was_asked and j.receipt -> 'notSeenOnScreen' ? f.key then jsonb_build_object('key', f.key, 'asked', j.receipt -> 'asked' -> f.key, 'found', j.receipt -> 'found' -> f.key, 'notSeenOnScreen', true)
               when f.was_asked then jsonb_build_object('key', f.key, 'asked', j.receipt -> 'asked' -> f.key, 'shown', j.receipt -> 'screenReadback' -> f.key, 'found', j.receipt -> 'found' -> f.key)
               -- Nobody asked for this number. The program found it, and here it is from the screen and from the file.
               else jsonb_build_object('key', f.key, 'shown', j.receipt -> 'screenRowKey', 'found', j.receipt -> 'fileRowKey') end order by f.n), '[]')
          from f where f.seen and (f.was_asked or (j.kind = 'add' and f.picked))),
      'hidden', (select coalesce(jsonb_agg(f.key order by f.n), '[]') from f where f.was_asked and not f.seen)))
$$;

-- JobInSnapshot of the contract.
create or replace function private.job_view(j private.jobs, who text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', j.id, 'kind', j.kind, 'state', j.state, 'stateVersion', j.state_version, 'reason', private.seen_reason(j, who),
           'targetJobId', case when j.kind = 'undo' then j.request -> 'targetJobId' end,
           'queuePosition', case when j.state = 'waiting' then private.place_in_line(j) end))
         || case when j.receipt is not null then jsonb_build_object('receipt', private.receipt_view(j, who)) else '{}' end
$$;

-- JobAnswer of the contract: what every call gives back that has a job.
create function private.job_answer(j private.jobs, who private.caller) returns jsonb
language sql stable set search_path = '' as $$
  select private.that_fits(private.job_view(j, who.role)) || jsonb_strip_nulls(jsonb_build_object('shopId', j.shop_id, 'rightsVersion', who.rights, 'draftId', j.request #> '{draft,id}'))
$$;

-- The caller holds the lock on the shop. The version, the event and the wake can then never be forgotten.
create or replace function private.set_state(shop uuid, job uuid, new_state text, why text default null) returns private.jobs
language plpgsql volatile set search_path = '' as $$
declare
  j private.jobs;
  v_event integer;
  v_rev integer;
begin
  update private.jobs t set state = new_state, reason = left(why, 200), state_version = t.state_version + 1
   where t.shop_id = shop and t.id = job returning * into strict j;
  update private.shops s set last_event = s.last_event + 1 where s.id = shop returning s.last_event, s.head_rev into v_event, v_rev;
  insert into private.state_events (shop_id, event_no, job_id, state_version, body)
  values (shop, v_event, job, j.state_version, jsonb_build_object('id', j.id, 'kind', j.kind, 'state', j.state, 'stateVersion', j.state_version, 'rev', v_rev)
          || case when j.state = 'waiting' then jsonb_build_object('queuePosition', private.place_in_line(j)) else '{}' end);
  -- A job that waits always has an open wake, also when it comes back into the line.
  update private.wakes w set done_at = case when j.state <> 'waiting' then now() end where w.shop_id = shop and w.job_id = job and (w.done_at is null) <> (j.state = 'waiting');
  return j;
end $$;

-- ---------- the calls ----------

drop function public.add_job(jsonb, text);
-- Only `add` and `edit` come in here. Each other kind has a function that knows its rules.
create function public.add_job(job jsonb, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller;
  s private.shops;
  j private.jobs;
  d private.drafts;
  v_id uuid := private.as_uuid(job ->> 'id');
  v_shop uuid := private.as_uuid(job ->> 'shopId');
  v_kind text := job ->> 'kind';
  v_hash bytea := private.hash_of(job::text);
  v_known text[] := array['id', 'deviceId', 'shopId', 'placeVersion', 'place', 'kind', 'formId', 'formVersion', 'values', 'draft'];
begin
  who := private.enter(add_job.shop_id, guest_credential);
  if v_shop is distinct from who.shop_id then
    perform private.no_such_shop();                        -- the same words as for a shop that is not there
  end if;

  -- From here on the caller belongs to this shop, so a clear answer gives nothing away.
  if octet_length(job::text) > 20000 then
    perform private.refuse(413, 'too_long', 'this entry is too long');
  end if;
  if v_kind = 'edit' then v_known := array_append(v_known, 'editsRow'); end if;
  if v_id is null or private.as_uuid(job ->> 'deviceId') is null or job ->> 'place' is distinct from 'cloud'
     or v_kind is null or v_kind not in ('add', 'edit') or job - v_known <> '{}'
     or not private.is_count(job -> 'formVersion', 1) or not private.is_count(job -> 'placeVersion', 1)
     or jsonb_typeof(job -> 'formId') is distinct from 'string' then
    perform private.refuse(422, 'not_an_entry', 'not an entry this shop can take');
  end if;

  select * into strict s from private.shops t where t.id = who.shop_id for update;
  j := private.asked_before(s.id, v_id, v_hash);
  if j.id is not null then
    return private.job_answer(j, who);
  end if;
  -- Two people finish the same draft. There is one entry, and the second one gets that.
  if job ? 'draft' then
    select * into d from private.drafts t where t.shop_id = s.id and t.id = private.as_uuid(job #>> '{draft,id}') for update;
    if not found then
      perform private.refuse(422, 'no_such_draft', 'this shop has no such draft');
    end if;
    if d.job_id is not null then
      select * into strict j from private.jobs t where t.shop_id = s.id and t.id = d.job_id;
      return private.job_answer(j, who);
    end if;
    if d.version::text is distinct from job #>> '{draft,version}' then
      perform private.refuse(409, 'draft_has_changed', 'somebody changed this draft');
    end if;
  end if;

  if s.write_place <> 'cloud' or job ->> 'placeVersion' <> s.place_version::text then
    perform private.refuse(409, 'place_moved', 'this shop works in another place now');
  end if;
  perform private.check_values(s.program_id, job ->> 'formId', (job ->> 'formVersion')::integer, who.role, job -> 'values', v_kind = 'add');
  if v_kind = 'edit' then
    if jsonb_typeof(job #> '{editsRow,key}') is distinct from 'string' or not private.is_count(job #> '{editsRow,rowVersion}', 1)
       or coalesce(job #>> '{editsRow,seenHash}', '') !~ '^[0-9a-f]{64}$' or (job -> 'editsRow') - array['key', 'rowVersion', 'seenHash'] <> '{}'
       or exists (select from private.fields_of(s.program_id, job ->> 'formId', (job ->> 'formVersion')::integer) f where f.is_key and job -> 'values' ? f.key) then
      perform private.refuse(422, 'not_an_entry', 'a change needs the record it is about, and cannot give it another number');
    end if;
  end if;

  if v_kind = 'add' then
    -- The hash is over what the phone sent, so the same call again is still the same one.
    job := jsonb_set(job, '{values}', private.filled(s.program_id, job ->> 'formId', (job ->> 'formVersion')::integer, job -> 'values'));
  end if;
  update private.guest_sessions g set device_id = (job ->> 'deviceId')::uuid where g.id = who.session_id;
  update private.member_sessions ms set device_id = (job ->> 'deviceId')::uuid where ms.id = who.session_id;
  j := private.put_in_line(s, who, job, v_hash);
  update private.drafts t set job_id = j.id, claimed_by = j.device_id where t.shop_id = s.id and t.id = d.id;
  return private.job_answer(j, who);
end $$;

-- `null`: this shop has no such number, so the phone may send it again. An error: the caller has no shop (any more).
create or replace function public.read_job(job_id uuid, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(read_job.shop_id, guest_credential);
  j private.jobs;
begin
  select * into j from private.jobs t where t.shop_id = who.shop_id and t.id = read_job.job_id;
  return case when found then private.job_answer(j, who) end;
end $$;

drop function public.find_records(uuid, text, text, text);
-- At most 50 records, and never a part of a list: somebody who is not in it looks like somebody who is not in the book.
create function public.find_records(shop_id uuid default null, form_id text default null, query text default '', guest_credential text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(find_records.shop_id, guest_credential);
  v_query text := btrim(coalesce(find_records.query, ''));
  v_program text := (select s.program_id from private.shops s where s.id = who.shop_id);
  v_seen text[];
  v_found jsonb;
  v_one jsonb;
begin
  if private.newest_form(v_program, find_records.form_id) is null then
    perform private.refuse(422, 'no_such_form', 'this shop has no such form');
  end if;
  if length(v_query) > 200 then
    perform private.refuse(422, 'search_too_long', 'use a shorter search');
  end if;
  v_seen := array(select private.seen_keys(v_program, find_records.form_id, who.role));
  select coalesce(jsonb_agg(x.line order by x.n), '[]'), jsonb_agg(x.line) filter (where x.key = v_query) into v_found, v_one from (
    select r.key, row_number() over (order by r.key = v_query desc, case when r.key ~ '^[0-9]{1,18}$' then r.key::bigint end, r.key collate "C") as n,
           -- `rev` and `copy` are of one book: the one that last changed this record.
           jsonb_build_object('rev', r.rev, 'formId', r.form_id, 'key', r.key, 'rowVersion', r.row_version, 'hash', r.hash, 'values', seen.vals, 'copy', c.sha) as line
      from private.records r
      join private.copies c on c.shop_id = r.shop_id and c.rev = r.rev
      left join private.record_private p on p.shop_id = r.shop_id and p.form_id = r.form_id and p.key = r.key
      cross join lateral (select private.only_keys(r."values" || coalesce(p."values", '{}'), v_seen) as vals) seen
     where r.shop_id = who.shop_id and r.form_id = find_records.form_id
       -- Only what this role can see is searched. Otherwise the number of rows gives a hidden value away.
       and (v_query = '' or r.key = v_query or exists (select from jsonb_each_text(seen.vals) v where strpos(lower(v.value), lower(v_query)) > 0))
     order by n limit 51) x;
  if jsonb_array_length(v_found) > 50 or octet_length(v_found::text) > private.most_bytes() then
    if jsonb_array_length(v_found) > 1 and v_one is null then
      perform private.refuse(422, 'search_too_wide', 'too many records fit, use a longer word');
    end if;
    v_found := coalesce(v_one, v_found);
    if octet_length(v_found::text) > private.most_bytes() then
      perform private.refuse(422, 'answer_too_large', 'this record is too large to show');
    end if;
  end if;
  return v_found;
end $$;

create or replace function public.request_undo(request_id uuid, preview_id uuid, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(request_undo.shop_id, guest_credential);
  s private.shops;
  j private.jobs;
  o private.jobs;
  p private.previews;
  v_hash bytea := private.call_hash('request_undo', jsonb_build_array(request_undo.preview_id));
  v_why text;
begin
  perform private.need_number(request_id);
  select * into strict s from private.shops t where t.id = who.shop_id for update;
  j := private.asked_before(s.id, request_id, v_hash);
  if j.id is not null then
    return private.job_answer(j, who);
  end if;
  select * into p from private.previews t where t.shop_id = s.id and t.id = request_undo.preview_id;
  if not found or p.state <> 'ready' or p.seen_at is null or p.ends_at <= clock_timestamp() then
    perform private.refuse(409, 'no_preview', 'look at what would go first');
  end if;
  select * into strict o from private.jobs t where t.shop_id = s.id and t.id = p.target_job_id;
  perform private.only_own(who, o);
  v_why := private.why_no_undo(s, o);
  if v_why is not null and p.expected_head = s.head_rev then
    perform private.refuse(409, v_why, 'this entry cannot be taken back');
  end if;
  -- A book that has moved since the preview ends it as `conflict`, and the person sees a new one.
  j := private.put_in_line(s, who, private.new_request(s, who, request_id, 'undo', jsonb_build_object('targetJobId', o.id, 'expectedHead', p.expected_head, 'previewId', p.id)), v_hash);
  return private.job_answer(j, who);
end $$;

create or replace function public.restore_copy(request_id uuid, rev integer, expected_head integer, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(restore_copy.shop_id, guest_credential);
  s private.shops;
  j private.jobs;
  v_hash bytea := private.call_hash('restore_copy', jsonb_build_array(restore_copy.rev, restore_copy.expected_head));
begin
  perform private.only_owner(who);
  perform private.need_number(request_id);
  select * into strict s from private.shops t where t.id = who.shop_id for update;
  j := private.asked_before(s.id, request_id, v_hash);
  if j.id is not null then
    return private.job_answer(j, who);
  end if;
  if restore_copy.expected_head is null or not exists (select from private.copies c where c.shop_id = s.id and c.rev = restore_copy.rev and c.rev < s.head_rev) then
    perform private.refuse(422, 'no_such_copy', 'this shop has no such older copy');
  end if;
  j := private.put_in_line(s, who, private.new_request(s, who, request_id, 'restore', jsonb_build_object('targetRev', restore_copy.rev, 'expectedHead', restore_copy.expected_head)), v_hash);
  return private.job_answer(j, who);
end $$;

-- A place in the line for the keyboard. The machine gives it when it is this one's turn and the person is still there.
create or replace function public.take_keyboard(request_id uuid, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(take_keyboard.shop_id, guest_credential);
  s private.shops;
  j private.jobs;
  v_hash bytea := private.call_hash('take_keyboard', to_jsonb(private.session_of(who)));
begin
  perform private.need_number(request_id);
  select * into strict s from private.shops t where t.id = who.shop_id for update;
  if not private.sees_all(s.program_id, who.role) then
    perform private.refuse(403, 'only_the_owner', 'the old screen shows more than you may see');
  end if;
  -- Without the number of a sign-in two phones of one person look like one, and both could type.
  if who.user_id is not null and not exists (select from private.member_sessions ms where ms.id = who.session_id and ms.sign_in <> '') then
    perform private.refuse(403, 'no_session', 'sign in again to use the keyboard');
  end if;
  j := private.asked_before(s.id, request_id, v_hash);
  if j.id is null then
    j := private.put_in_line(s, who, private.new_request(s, who, request_id, 'desk', jsonb_build_object('sessionId', private.session_of(who))), v_hash);
  end if;
  return private.job_answer(j, who);
end $$;

-- The person has looked into it. This changes no book, and the state still says what happened.
create or replace function public.close_job(job_id uuid, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(close_job.shop_id, guest_credential);
  j private.jobs;
begin
  perform private.only_owner(who);
  update private.jobs t set closed_at = coalesce(t.closed_at, now())
   where t.shop_id = who.shop_id and t.id = close_job.job_id and t.state in ('unsure', 'set_aside') returning * into j;
  if not found then
    perform private.refuse(422, 'nothing_to_close', 'this shop has no such open question');
  end if;
  return private.job_answer(j, who);
end $$;

-- Somebody else changed the record first. The person has seen that version now and still wants their own values.
create or replace function public.keep_mine(request_id uuid, job_id uuid, row_version integer, seen_hash text, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(keep_mine.shop_id, guest_credential);
  s private.shops;
  j private.jobs;
  o private.jobs;
  v_hash bytea := private.call_hash('keep_mine', jsonb_build_array(keep_mine.job_id, keep_mine.row_version, keep_mine.seen_hash));
begin
  perform private.need_number(request_id);
  select * into strict s from private.shops t where t.id = who.shop_id for update;
  j := private.asked_before(s.id, request_id, v_hash);
  if j.id is not null then
    return private.job_answer(j, who);
  end if;
  select * into o from private.jobs t where t.shop_id = s.id and t.id = keep_mine.job_id;
  if not found then
    perform private.refuse(422, 'no_such_job', 'this shop has no such entry');
  end if;
  perform private.only_own(who, o);
  if o.kind <> 'edit' or o.state <> 'conflict' then
    perform private.refuse(409, 'not_in_conflict', 'nobody else changed this record');
  end if;
  if coalesce(keep_mine.row_version, 0) < 1 or coalesce(keep_mine.seen_hash, '') !~ '^[0-9a-f]{64}$' then
    perform private.refuse(422, 'not_an_entry', 'say which version the person has seen');
  end if;
  -- Every rule for an edit counts again, with the form and the rights of today.
  perform private.check_values(s.program_id, o.form_id, private.newest_form(s.program_id, o.form_id), who.role, o.request -> 'values', false);
  j := private.put_in_line(s, who, (o.request - 'draft') || jsonb_build_object('id', request_id, 'placeVersion', s.place_version,
         'deviceId', private.device_of(who), 'formVersion', private.newest_form(s.program_id, o.form_id),
         'editsRow', jsonb_build_object('key', o.request #> '{editsRow,key}', 'rowVersion', keep_mine.row_version, 'seenHash', keep_mine.seen_hash)), v_hash);
  return private.job_answer(j, who);
end $$;

-- ---------- what a good receipt is ----------

-- The rules of `receiptProblems` in the contract, and the request that we stored. Null when all is well.
create or replace function private.typed_problem(s private.shops, j private.jobs, k private.checks) returns text
language plpgsql stable set search_path = '' as $$
declare
  p jsonb := k.proof;
  v_asked jsonb := k.proof -> 'asked';
  v_wanted jsonb := j.request -> 'values';
  v_add boolean := j.kind = 'add';
  v_added jsonb := private.form_rows(k.records -> 'added');
  v_changed jsonb := private.form_rows(k.records -> 'changed');
  v_row jsonb := case when j.kind = 'add' then v_added else v_changed end -> 0;
  v_old jsonb;
  v_map jsonb;
  part text;
begin
  if jsonb_array_length(v_added) <> v_add::integer or jsonb_array_length(v_changed) <> (not v_add)::integer or k.records -> 'deleted' <> '[]'
     or v_row ->> 'formId' is distinct from j.form_id or private.strange_table(s.program_id, j.form_id, j.map_version, k.records) then
    return 'rows';
  end if;
  if (v_row ->> 'key') is null or array[p ->> 'changedRowKey', p ->> 'fileRowKey', p ->> 'screenRowKey'] is distinct from array_fill(v_row ->> 'key', array[3]) then
    return 'row_keys';
  end if;
  if (p ->> 'rowsAfter')::integer is distinct from (p ->> 'rowsBefore')::integer + v_add::integer
     or p -> 'reopenedSame' is distinct from 'true' or p -> (case when v_add then 'oldRowsSame' else 'otherRowsSame' end) is distinct from 'true' then
    return 'row_count';
  end if;

  -- Each value of the stored request, and nothing more. A number that the program picked stands only in the three row keys, as a plain number.
  if v_asked is distinct from v_wanted then
    return 'asked';
  end if;
  if v_add and v_row ->> 'key' !~ '^[1-9][0-9]*$' and exists (select from private.fields_of(s.program_id, j.form_id, j.map_version) f where f.picked) then
    return 'row_keys';
  end if;
  -- What the screen could not show has no value there, or one that does not count.
  if exists (select from jsonb_object_keys(p -> 'screenReadback') x(key) where not v_asked ? x.key)
     or exists (select from jsonb_object_keys(v_asked) x(key) where not p -> 'screenReadback' ? x.key and not p -> 'notSeenOnScreen' ? x.key) then
    return 'screenReadback';
  end if;
  foreach part in array array['found', 'askedBytes', 'foundBytes'] loop
    if array(select jsonb_object_keys(p -> part) order by 1) is distinct from array(select jsonb_object_keys(v_asked) order by 1) then
      return part;
    end if;
  end loop;
  if exists (select from jsonb_array_elements_text(p -> 'notSeenOnScreen') x(key) where not v_asked ? x.key) then
    return 'notSeenOnScreen';
  end if;
  if exists (select from jsonb_each_text(v_asked) a
              where p -> 'found' ->> a.key is distinct from a.value
                 or v_row -> 'values' ->> a.key is distinct from a.value
                 or p -> 'foundBytes' ->> a.key is distinct from p -> 'askedBytes' ->> a.key
                 or (a.value <> '' and p -> 'askedBytes' ->> a.key = '')
                 or (p -> 'screenReadback' ->> a.key is distinct from a.value and not coalesce(p -> 'notSeenOnScreen' ? a.key, false))) then
    return 'value';
  end if;

  -- A column that no box stands for may change only when the map says so.
  select m.map into v_map from private.form_maps m where m.program_id = s.program_id and m.form_id = j.form_id and m.version = j.map_version;
  if exists (select from jsonb_array_elements_text(coalesce(v_row -> 'other', '[]')) o(col)
              where not exists (select from jsonb_array_elements(v_map -> 'sideChanges') c where c ->> 'file' = v_map ->> 'file' and c ->> 'column' = o.col)) then
    return 'unlisted_column';
  end if;

  select r."values" || coalesce(h."values", '{}') into v_old
    from private.records r left join private.record_private h using (shop_id, form_id, key)
   where r.shop_id = s.id and r.form_id = j.form_id and r.key = v_row ->> 'key';
  if v_add then
    return case when found then 'old_row'                   -- it looks like the new one, but it was there before
                -- A box that nobody sent stays empty, but for the number and for what the map says the program fills in itself.
                when exists (select from private.fields_of(s.program_id, j.form_id, j.map_version) f
                              where not f.is_key and not v_asked ? f.key and coalesce(v_row -> 'values' ->> f.key, '') <> ''
                                and not exists (select from jsonb_array_elements(v_map -> 'sideChanges') c where c ->> 'file' = v_map ->> 'file' and c ->> 'column' = f.col)) then 'unasked_change' end;
  end if;
  if not found or v_row ->> 'key' is distinct from j.request #>> '{editsRow,key}' then
    return 'other_record';
  end if;
  if exists (select from jsonb_object_keys(v_old || (v_row -> 'values')) x(key)
              where not v_wanted ? x.key and v_old -> x.key is distinct from v_row -> 'values' -> x.key) then
    return 'unasked_change';
  end if;
  return null;
end $$;

grant execute on function public.add_job(jsonb, text, uuid),
  public.find_records(uuid, text, text, text) to anon, authenticated;

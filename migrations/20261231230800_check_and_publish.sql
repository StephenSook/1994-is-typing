-- The second pair of eyes, and the only way that a book ever changes.

-- ---------- for the checker ----------

-- Everything the checker needs, from here and not from the machine.
create function public.check_job(shop_id uuid, fence integer, job_id uuid, attempt integer, caller_key text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops;
  j private.jobs;
  c private.copies;
begin
  perform private.only_caller('checker', caller_key);
  select * into s from private.shops t where t.id = check_job.shop_id and t.fence = check_job.fence;
  j := private.held(s, check_job.job_id, check_job.attempt);
  if j.id is null or j.state <> 'checking' then
    perform private.refuse(409, 'not_held', 'this try is not being checked');
  end if;
  c := private.head_of(s);
  return jsonb_build_object('request', j.request, 'requestHash', encode(j.body_hash, 'hex'), 'mapVersion', j.map_version,
    'manifest', (select p.manifest from private.programs p where p.id = s.program_id),
    'map', (select m.map from private.form_maps m where m.program_id = s.program_id and m.form_id = j.form_id and m.version = j.map_version),
    'fields', (select f.form -> 'fields' from private.forms f where f.program_id = s.program_id and f.form_id = j.form_id and f.version = j.map_version),
    'parentRev', c.rev, 'parentSha', c.sha, 'parentObject', c.object, 'parentObjectVersion', c.object_version,
    'rowVersion', (select r.row_version from private.records r where r.shop_id = s.id and r.form_id = j.form_id and r.key = j.request #>> '{editsRow,key}'),
    'target', (select jsonb_build_object('rev', t.rev, 'sha', t.sha, 'object', t.object, 'objectVersion', t.object_version) from private.copies t
                where j.kind = 'restore' and t.shop_id = s.id and t.rev::text = j.request ->> 'targetRev'));
end $$;

-- One verdict for each try, and it stays. A bad one goes to another table, where `publish` never looks.
create function public.write_check(shop_id uuid, fence integer, job_id uuid, attempt integer, verdict jsonb, caller_key text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops;
  j private.jobs;
  v_ok boolean := verdict -> 'ok' = 'true';
  v_sha text;
  v_was_ok boolean;
begin
  perform private.only_caller('checker', caller_key);
  select * into s from private.shops t where t.id = write_check.shop_id for update;
  if s.fence is distinct from write_check.fence then
    perform private.refuse(403, 'old_fence', 'another machine has this shop now');
  end if;
  j := private.held(s, write_check.job_id, write_check.attempt);
  if j.id is null or j.state <> 'checking' then
    perform private.refuse(409, 'not_held', 'this try is not being checked');
  end if;
  select x.sha, x.ok into v_sha, v_was_ok from (
    select k.sha, true from private.checks k where k.shop_id = s.id and k.job_id = j.id and k.fence = j.fence and k.attempt = j.attempt
    union all
    select f.sha, false from private.check_failures f where f.shop_id = s.id and f.job_id = j.id and f.fence = j.fence and f.attempt = j.attempt) x(sha, ok);
  if found then
    if v_sha is distinct from verdict ->> 'sha' or v_was_ok is distinct from coalesce(v_ok, false) then
      perform private.refuse(409, 'checked_already', 'this try has another verdict already');
    end if;
    return jsonb_build_object('ok', v_was_ok);
  end if;
  if v_ok then
    if verdict ->> 'parentRev' is distinct from s.head_rev::text then
      perform private.refuse(409, 'wrong_parent', 'the book has moved');
    end if;
    insert into private.checks (shop_id, job_id, fence, attempt, parent_rev, parent_sha, sha, object, object_version, map_version, request_hash, diff, row_changes, proof, evidence)
    values (s.id, j.id, j.fence, j.attempt, s.head_rev, verdict ->> 'parentSha', verdict ->> 'sha', verdict ->> 'object', verdict ->> 'objectVersion',
            (verdict ->> 'mapVersion')::integer, verdict ->> 'requestHash', verdict -> 'diff', verdict -> 'rowChanges', verdict -> 'proof', verdict -> 'evidence');
  else
    insert into private.check_failures (shop_id, job_id, fence, attempt, sha, object, reasons)
    values (s.id, j.id, j.fence, j.attempt, verdict ->> 'sha', verdict ->> 'object', coalesce(verdict -> 'reasons', '[]'));
  end if;
  return jsonb_build_object('ok', coalesce(v_ok, false));
end $$;

-- ---------- what a good receipt is ----------

-- The rules of `receiptProblems` in the contract, and the request that we stored. Null when all is well.
create function private.typed_problem(s private.shops, j private.jobs, k private.checks) returns text
language plpgsql stable set search_path = '' as $$
declare
  p jsonb := k.proof;
  v_asked jsonb := k.proof -> 'asked';
  v_wanted jsonb := j.request -> 'values';
  v_add boolean := j.kind = 'add';
  v_row jsonb := k.row_changes -> case when j.kind = 'add' then 'added' else 'changed' end -> 0;
  v_old jsonb;
  v_map jsonb;
  part text;
begin
  if jsonb_array_length(k.row_changes -> 'added') <> v_add::integer or jsonb_array_length(k.row_changes -> 'changed') <> (not v_add)::integer
     or jsonb_array_length(k.row_changes -> 'deleted') <> 0 or v_row ->> 'formId' is distinct from j.form_id then
    return 'rows';
  end if;
  if (v_row ->> 'key') is null or array[p ->> 'changedRowKey', p ->> 'fileRowKey', p ->> 'screenRowKey'] is distinct from array_fill(v_row ->> 'key', array[3]) then
    return 'row_keys';
  end if;
  if (p ->> 'rowsAfter')::integer is distinct from (p ->> 'rowsBefore')::integer + v_add::integer
     or p -> 'reopenedSame' is distinct from 'true' or p -> (case when v_add then 'oldRowsSame' else 'otherRowsSame' end) is distinct from 'true' then
    return 'row_count';
  end if;

  -- Each value that was sent, and nothing more. Only the number of a new record may be added, because the machine picks it.
  if v_asked is null or not v_asked @> v_wanted or exists (
       select from jsonb_object_keys(v_asked - array(select jsonb_object_keys(v_wanted))) x(key)
        where not v_add or x.key not in (select f.key from private.fields_of(s.program_id, j.form_id, j.map_version) f where f.is_key)) then
    return 'asked';
  end if;
  foreach part in array array['screenReadback', 'found', 'askedBytes', 'foundBytes'] loop
    if array(select jsonb_object_keys(p -> part) order by 1) is distinct from array(select jsonb_object_keys(v_asked) order by 1) then
      return part;
    end if;
  end loop;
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
    return case when found then 'old_row' end;             -- it looks like the new one, but it was there before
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

-- Null when this check proves this job. An `import` comes with its own row of the plan, and is refused until then.
create function private.proof_problem(s private.shops, j private.jobs, k private.checks) returns text
language plpgsql stable set search_path = '' as $$
begin
  if k.proof ->> 'jobId' is distinct from j.id::text or k.proof ->> 'kind' is distinct from j.kind or k.proof ->> 'place' is distinct from 'cloud'
     or k.proof ->> 'parentRev' is distinct from s.head_rev::text or k.proof ->> 'sha' is distinct from k.sha then
    return 'other_job';
  end if;
  return case j.kind when 'add' then private.typed_problem(s, j, k) when 'edit' then private.typed_problem(s, j, k)
                     when 'undo' then private.undo_problem(s, j, k) when 'restore' then private.restore_problem(s, j, k)
                     when 'desk' then private.desk_problem(s, j, k) else 'unknown_kind' end;
end $$;

-- The records after this change. The rows come from the checker, never from the machine.
create function private.apply_rows(s private.shops, k private.checks, new_rev integer) returns void
language plpgsql volatile set search_path = '' as $$
declare
  r jsonb;
begin
  delete from private.records t using jsonb_array_elements(k.row_changes -> 'deleted') x
   where t.shop_id = s.id and t.form_id = x ->> 'formId' and t.key = x ->> 'key';
  for r in select x from jsonb_array_elements((k.row_changes -> 'added') || (k.row_changes -> 'changed')) x where x ->> 'formId' is not null loop
    perform private.put_record(s, r ->> 'formId', r ->> 'key', r -> 'values', new_rev);
  end loop;
end $$;

-- Everything that moves with this job, but not the job itself.
create function private.apply_kind(s private.shops, j private.jobs, k private.checks, new_rev integer) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if j.kind = 'restore' then
    perform private.apply_restore(s, j, new_rev);
  else
    perform private.apply_rows(s, k, new_rev);
  end if;
  if j.kind = 'undo' then
    perform private.leave_book(s.id, (j.request ->> 'targetJobId')::uuid, new_rev);
  end if;
end $$;

-- ---------- the one way ----------

-- In one step: the head, the records, the receipt, the state and the events. Or nothing at all.
-- Asked twice, it gives back the job as it is now.
create function public.publish(shop_id uuid, fence integer, secret text, job_id uuid, attempt integer, parent_rev integer, sha text, receipt_draft jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(publish.shop_id, publish.fence, publish.secret);
  j private.jobs := private.held(s, publish.job_id, publish.attempt);
  h private.copies := private.head_of(s);
  k private.checks;
  v_problem text;
begin
  if j.id is null or private.is_over(s) then
    return private.not_held(s, publish.job_id, publish.attempt);
  end if;
  if j.state <> 'checking' then
    perform private.refuse(409, 'not_checking', 'start_checking comes first');
  end if;
  if publish.parent_rev is distinct from s.head_rev then
    perform private.refuse(409, 'wrong_parent', 'the book has moved');
  end if;
  select * into k from private.checks t
   where t.shop_id = s.id and t.job_id = j.id and t.fence = j.fence and t.attempt = j.attempt
     and t.parent_rev = h.rev and t.parent_sha = h.sha and t.sha = publish.sha
     and t.map_version is not distinct from j.map_version and t.request_hash = encode(j.body_hash, 'hex');
  if not found then
    perform private.refuse(409, 'no_check', 'nobody has checked these files for this try');
  end if;
  if receipt_draft is distinct from k.proof then
    perform private.refuse(409, 'other_receipt', 'the checker saw something else');
  end if;
  if j.kind = 'edit' and not private.still_the_same(s.id, j.form_id, j.request -> 'editsRow') then
    v_problem := 'record_moved';
  else
    v_problem := private.proof_problem(s, j, k);
  end if;
  if v_problem is not null then
    perform private.refuse(409, 'bad_proof_' || v_problem, 'this check does not prove this entry');
  end if;

  update private.shops t set head_rev = t.head_rev + 1 where t.id = s.id returning * into s;
  insert into private.copies (shop_id, rev, sha, object, object_version, parent_rev, kind, job_id, made_by)
  values (s.id, s.head_rev, k.sha, k.object, k.object_version, h.rev, j.kind, j.id, j.made_by);
  perform private.apply_kind(s, j, k, s.head_rev);
  update private.jobs t set receipt = k.proof || jsonb_build_object('shopId', s.id, 'rev', s.head_rev) where t.shop_id = s.id and t.id = j.id;
  perform private.end_attempt(j, 'published');
  j := private.set_state(s.id, j.id, 'saved');
  perform private.keep_copy(s.id, s.head_rev);
  return private.job_now(j) || jsonb_build_object('rev', s.head_rev);
end $$;

grant execute on function public.check_job(uuid, integer, uuid, integer, text), public.write_check(uuid, integer, uuid, integer, jsonb, text) to service_role;
grant execute on function public.publish(uuid, integer, text, uuid, integer, integer, text, jsonb) to anon, authenticated;

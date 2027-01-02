-- Taking something back. A receipt is never erased, an old revision never changes, and a new one is written each time.

-- ---------- a request that the database writes for the caller ----------

-- The phone sends only a number and what it wants. The line needs a whole CloudJob.
create function private.new_request(s private.shops, who private.caller, id uuid, kind text, more jsonb) returns jsonb
language sql volatile set search_path = '' as $$
  select jsonb_build_object('id', new_request.id, 'shopId', s.id, 'placeVersion', s.place_version, 'place', 'cloud', 'kind', new_request.kind,
    'deviceId', coalesce(who.session_id, (select j.device_id from private.jobs j where j.shop_id = s.id and j.made_by = who.user_id order by j.seq desc limit 1), gen_random_uuid())) || more
$$;

-- What makes two of these requests the same one.
create function private.call_hash(name text, args jsonb) returns bytea
language sql immutable set search_path = '' as $$ select private.hash_of(name || args::text) $$;

create function private.need_number(id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if private.as_uuid(id::text) is null then
    perform private.refuse(422, 'no_number', 'a new number is needed for each request');
  end if;
end $$;

-- ---------- keep mine ----------

-- Somebody else changed the record first. The person has seen that version now and still wants their own values.
create function public.keep_mine(request_id uuid, job_id uuid, row_version integer, seen_hash text, guest_credential text default null, shop_id uuid default null) returns jsonb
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
    return private.job_view(j, who.role);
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
  j := private.put_in_line(s, who, (o.request - 'draft') || jsonb_build_object('id', request_id, 'placeVersion', s.place_version,
         'editsRow', jsonb_build_object('key', o.request #> '{editsRow,key}', 'rowVersion', keep_mine.row_version, 'seenHash', keep_mine.seen_hash)), v_hash);
  return private.job_view(j, who.role);
end $$;

-- An owner and a guest may take back what anybody did. Staff only what they did themselves.
create function private.only_own(who private.caller, j private.jobs) returns void
language plpgsql stable set search_path = '' as $$
begin
  if who.role = 'staff' and j.made_by is distinct from who.user_id then
    perform private.refuse(403, 'not_your_entry', 'only the owner can do this with the entry of somebody else');
  end if;
end $$;

-- ---------- undo ----------

-- Why this add cannot be taken back any more. Null when it can.
create function private.why_no_undo(s private.shops, o private.jobs) returns text
language plpgsql stable set search_path = '' as $$
begin
  if o.id is null or o.kind <> 'add' then
    return 'only_an_add';
  elsif o.state <> 'saved' then
    return 'not_saved';
  elsif exists (
    select from private.jobs x
      join private.attempts a on a.shop_id = x.shop_id and a.job_id = x.id and a.outcome = 'published'
      join private.checks k on k.shop_id = a.shop_id and k.job_id = a.job_id and k.fence = a.fence and k.attempt = a.attempt
      cross join lateral jsonb_array_elements((k.row_changes -> 'added') || (k.row_changes -> 'changed') || (k.row_changes -> 'deleted')) r
     where x.shop_id = s.id and x.state = 'saved' and x.kind in ('edit', 'desk', 'import') and (x.receipt ->> 'rev')::integer > (o.receipt ->> 'rev')::integer
       and r ->> 'formId' = o.form_id and r ->> 'key' = o.receipt ->> 'fileRowKey') then
    return 'changed_later';
  end if;
  return null;
end $$;

-- One RowChange of the contract, as this role may see it. A column that no box stands for is only for those who see everything.
create function private.seen_change(s private.shops, form text, version integer, who text, r jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select case when private.sees_all(s.program_id, who) then r else r || (
    select jsonb_object_agg(p.part, case when jsonb_typeof(r -> p.part) = 'object' then private.only_keys(r -> p.part, c.cols) else 'null' end)
      from unnest(array['before', 'after', 'beforeBytes', 'afterBytes']) p(part),
           (select array_agg(f.col) as cols from private.fields_of(s.program_id, form, version) f where f.key in (select private.seen_keys(s.program_id, form, who))) c) end
$$;

-- What an undo would do. A machine makes it on a side copy, so the first answer is null: ask again in a moment.
create function public.preview_undo(target_job_id uuid, expected_head integer, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(preview_undo.shop_id, guest_credential);
  s private.shops;
  o private.jobs;
  p private.previews;
  v_why text;
begin
  select * into strict s from private.shops t where t.id = who.shop_id for update;
  select * into o from private.jobs t where t.shop_id = s.id and t.id = preview_undo.target_job_id;
  if not found then
    perform private.refuse(422, 'no_such_job', 'this shop has no such entry');
  end if;
  perform private.only_own(who, o);
  v_why := private.why_no_undo(s, o);
  if v_why is not null then
    perform private.refuse(409, v_why, 'this entry cannot be taken back');
  end if;
  if preview_undo.expected_head is distinct from s.head_rev then
    perform private.refuse(409, 'book_moved', 'the book has changed, look again');
  end if;
  select * into p from private.previews t
   where t.shop_id = s.id and t.target_job_id = o.id and t.expected_head = s.head_rev and t.ends_at > clock_timestamp() order by t.ends_at desc limit 1;
  if not found then
    insert into private.previews (shop_id, target_job_id, expected_head, ends_at)
    select s.id, o.id, s.head_rev, date_trunc('milliseconds', clock_timestamp() + t.preview_time) from private.settings t;
    return null;
  elsif p.state = 'asked' then
    return null;
  elsif p.state = 'refused' then
    perform private.refuse(409, 'cannot_rebuild', coalesce(p.reason, 'this entry cannot be taken back'));
  end if;
  update private.previews t set seen_at = coalesce(t.seen_at, clock_timestamp()) where t.shop_id = s.id and t.id = p.id;
  return jsonb_build_object('previewId', p.id, 'targetJobId', o.id, 'expectedHead', p.expected_head, 
    'gone', (select coalesce(jsonb_agg(private.seen_change(s, o.form_id, o.map_version, who.role, r)), '[]') from jsonb_array_elements(p.diff -> 'deleted') r),
    'laterJobs', (select count(*) from private.jobs x where x.shop_id = s.id and x.state = 'saved' and x.kind in ('add', 'edit', 'desk') and (x.receipt ->> 'rev')::integer > (o.receipt ->> 'rev')::integer),
    'endsAt', private.utc(p.ends_at));
end $$;

-- For the machine: the next side copy to make, or null.
create function public.next_preview(shop_id uuid, fence integer, secret text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(next_preview.shop_id, next_preview.fence, next_preview.secret);
begin
  -- One for a book that has moved since is of no use to anybody.
  return (select jsonb_build_object('previewId', p.id, 'targetJobId', p.target_job_id, 'formId', o.form_id, 'mapVersion', o.map_version, 'key', o.receipt -> 'fileRowKey', 'parentRev', p.expected_head)
            from private.previews p join private.jobs o on o.shop_id = p.shop_id and o.id = p.target_job_id
           where p.shop_id = s.id and p.state = 'asked' and p.expected_head = s.head_rev and p.ends_at > clock_timestamp() order by p.ends_at limit 1);
end $$;

-- `made`: {sha, object, objectVersion, diff}. Or {reason} when it cannot be done, which names the step.
create function public.preview_made(shop_id uuid, fence integer, secret text, preview_id uuid, made jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(preview_made.shop_id, preview_made.fence, preview_made.secret);
begin
  if not coalesce(case when made ? 'sha' then made ->> 'sha' ~ '^[0-9a-f]{64}$' and private.has_parts(made, '{"object": "string", "diff": "object"}') and private.has_parts(made -> 'diff', '{"deleted": "array"}')
                       else private.has_parts(made, '{"reason": "string"}') end, false) then
    perform private.refuse(422, 'bad_preview', 'a part of this preview is missing or wrong');
  end if;
  update private.previews p set state = case when made ? 'sha' then 'ready' else 'refused' end, sha = made ->> 'sha', object = made ->> 'object',
         object_version = made ->> 'objectVersion', diff = made -> 'diff', reason = left(made ->> 'reason', 200)
   where p.shop_id = s.id and p.id = preview_made.preview_id and p.state = 'asked';
  return jsonb_build_object('taken', found);
end $$;

create function public.request_undo(request_id uuid, preview_id uuid, guest_credential text default null, shop_id uuid default null) returns jsonb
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
    return private.job_view(j, who.role);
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
  return private.job_view(j, who.role);
end $$;

create function private.undo_problem(s private.shops, j private.jobs, k private.checks) returns text
language plpgsql stable set search_path = '' as $$
declare
  o private.jobs;
  v_gone jsonb := k.row_changes -> 'deleted';
begin
  select * into o from private.jobs t where t.shop_id = s.id and t.id = (j.request ->> 'targetJobId')::uuid;
  if private.why_no_undo(s, o) is not null then
    return private.why_no_undo(s, o);
  elsif not exists (select from private.previews p where p.shop_id = s.id and p.id = (j.request ->> 'previewId')::uuid and p.target_job_id = o.id and p.sha = k.sha) then
    return 'other_preview';                                 -- only the very files that the person said yes to
  elsif private.form_rows(k.row_changes -> 'added') <> '[]' or private.form_rows(k.row_changes -> 'changed') <> '[]' or jsonb_array_length(v_gone) <> 1
     or private.strange_table(s.program_id, o.form_id, o.map_version, k.row_changes)
     or v_gone #>> '{0,formId}' is distinct from o.form_id or v_gone #>> '{0,key}' is distinct from o.receipt ->> 'fileRowKey'
     or k.proof ->> 'goneRowKey' is distinct from o.receipt ->> 'fileRowKey' or k.proof -> 'laterJobsSame' is distinct from 'true' then
    return 'rows';
  end if;
  return null;
end $$;

create function private.leave_book(shop uuid, job uuid, new_rev integer) returns void
language plpgsql volatile set search_path = '' as $$
begin
  update private.jobs t set superseded_by_rev = new_rev where t.shop_id = shop and t.id = job;
  perform private.set_state(shop, job, 'undone');
end $$;

-- ---------- restore ----------

create function public.restore_copy(request_id uuid, rev integer, expected_head integer, guest_credential text default null, shop_id uuid default null) returns jsonb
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
    return private.job_view(j, who.role);
  end if;
  if restore_copy.expected_head is null or not exists (select from private.copies c where c.shop_id = s.id and c.rev = restore_copy.rev and c.rev < s.head_rev) then
    perform private.refuse(422, 'no_such_copy', 'this shop has no such older copy');
  end if;
  j := private.put_in_line(s, who, private.new_request(s, who, request_id, 'restore', jsonb_build_object('targetRev', restore_copy.rev, 'expectedHead', restore_copy.expected_head)), v_hash);
  return private.job_view(j, who.role);
end $$;

create function private.restore_problem(s private.shops, j private.jobs, k private.checks) returns text
language sql stable set search_path = '' as $$
  select case when k.proof -> 'sameAsRev' is distinct from j.request -> 'targetRev' then 'other_copy'
              when not exists (select from private.copies c where c.shop_id = s.id and c.rev::text = j.request ->> 'targetRev' and c.sha = k.sha) then 'other_bytes' end
$$;

-- The values come from that copy's own records, also the hidden ones. A record that does not differ is not touched.
create function private.apply_restore(s private.shops, j private.jobs, new_rev integer) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_target integer := (j.request ->> 'targetRev')::integer;
  r record;
begin
  delete from private.records t where t.shop_id = s.id
     and not exists (select from private.copy_records c where c.shop_id = s.id and c.rev = v_target and c.form_id = t.form_id and c.key = t.key);
  for r in select c.form_id, c.key, c."values" || c.private_values as vals from private.copy_records c
             left join private.records t on t.shop_id = c.shop_id and t.form_id = c.form_id and t.key = c.key
             left join private.record_private p on p.shop_id = c.shop_id and p.form_id = c.form_id and p.key = c.key
            where c.shop_id = s.id and c.rev = v_target and (t."values" || coalesce(p."values", '{}')) is distinct from (c."values" || c.private_values) loop
    perform private.put_record(s, r.form_id, r.key, r.vals, new_rev);
  end loop;

  -- What the copy lacks is taken back, and what it holds is saved again. This job itself is still `checking`, so it is not one of them.
  for r in select t.id from private.jobs t where t.shop_id = s.id and t.state = 'saved'
              and not exists (select from private.copy_jobs c where c.shop_id = s.id and c.rev = v_target and c.job_id = t.id) order by t.seq loop
    perform private.leave_book(s.id, r.id, new_rev);
  end loop;
  for r in select t.id from private.jobs t join private.copy_jobs c on c.shop_id = t.shop_id and c.rev = v_target and c.job_id = t.id
            where t.shop_id = s.id and t.state = 'undone' order by t.seq loop
    update private.jobs t set superseded_by_rev = null where t.shop_id = s.id and t.id = r.id;
    perform private.set_state(s.id, r.id, 'saved');
  end loop;
end $$;

grant execute on function public.keep_mine(uuid, uuid, integer, text, text, uuid), public.preview_undo(uuid, integer, text, uuid),
  public.request_undo(uuid, uuid, text, uuid), public.restore_copy(uuid, integer, integer, text, uuid) to anon, authenticated;
grant execute on function public.next_preview(uuid, integer, text), public.preview_made(uuid, integer, text, uuid, jsonb) to anon;

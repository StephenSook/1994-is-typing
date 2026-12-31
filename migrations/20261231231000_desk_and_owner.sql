-- The person at the old keyboard, and what only an owner does.

-- A place in the line for the keyboard. The machine gives it when it is this one's turn and the person is still there.
create function public.take_keyboard(request_id uuid, guest_credential text default null, shop_id uuid default null) returns jsonb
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
  j := private.asked_before(s.id, request_id, v_hash);
  if j.id is null then
    j := private.put_in_line(s, who, private.new_request(s, who, request_id, 'desk', jsonb_build_object('sessionId', private.session_of(who))), v_hash);
  end if;
  return private.job_view(j, who.role);
end $$;

-- Any row may have changed. It counts only when the person had the keyboard of this machine and gave it back in time.
create function private.desk_problem(s private.shops, j private.jobs, k private.checks) returns text
language sql stable set search_path = '' as $$
  select case
    when not exists (select from private.keyboards b where b.shop_id = s.id and b.job_id = j.id and b.given_back_at is not null and b.given_back_at <= b.until
                        and b.holder_session = j.request ->> 'sessionId') then 'no_keyboard'
    when array(select x from jsonb_array_elements_text(k.proof -> 'changedRowKeys') x order by 1) is distinct from
         array(select r ->> 'key' from jsonb_array_elements((k.row_changes -> 'added') || (k.row_changes -> 'changed') || (k.row_changes -> 'deleted')) r order by 1) then 'rows' end
$$;

-- ---------- only an owner ----------

create function public.pause_line(reason text, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(pause_line.shop_id, guest_credential);
begin
  perform private.only_owner(who);
  if coalesce(length(btrim(pause_line.reason)), 0) not between 1 and 200 then
    perform private.refuse(422, 'no_reason', 'give a short reason');
  end if;
  update private.shops t set paused_reason = btrim(pause_line.reason) where t.id = who.shop_id;
  return jsonb_build_object('paused', true);
end $$;

create function public.resume_line(guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(resume_line.shop_id, guest_credential);
begin
  perform private.only_owner(who);
  update private.shops t set paused_reason = null where t.id = who.shop_id;
  update private.wakes w set asked_at = now(), done_at = null from private.jobs j
   where w.shop_id = who.shop_id and j.shop_id = w.shop_id and j.id = w.job_id and j.state = 'waiting';
  return jsonb_build_object('paused', false, 'work', private.has_work(who.shop_id));
end $$;

-- The person has looked into it. This changes no book, and the state still says what happened.
create function public.close_job(job_id uuid, guest_credential text default null, shop_id uuid default null) returns jsonb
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
  return private.job_view(j, who.role);
end $$;

grant execute on function public.take_keyboard(uuid, text, uuid), public.pause_line(text, text, uuid), public.resume_line(text, uuid),
  public.close_job(uuid, text, uuid) to anon, authenticated;

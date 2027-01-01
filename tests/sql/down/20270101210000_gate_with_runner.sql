-- The functions from before come back as they were.
set local check_function_bodies = off;
drop function public.machine_copy(uuid, integer, text, integer, text, text, text);
create function public.machine_copy(shop_id uuid, fence integer, secret text, caller_key text, object text default null, new_sha text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops;
  v_found jsonb;
begin
  perform private.only_caller('gatekeeper', caller_key);
  s := private.as_machine(machine_copy.shop_id, machine_copy.fence, machine_copy.secret, '{reserved,starting,ready,stopping}');
  if new_sha is not null then
    if object is not null or new_sha !~ '^[0-9a-f]{64}$' then
      perform private.refuse(422, 'bad_hash', 'a new copy is named by its hash');
    end if;
    return jsonb_build_object('object', 'shops/' || s.id || '/' || new_sha, 'objectVersion', null);
  end if;
  select jsonb_build_object('object', x.object, 'objectVersion', x.object_version) into v_found from (
    select c.object, c.object_version, c.rev from private.copies c where c.shop_id = s.id
    union all
    select p.object, p.object_version, -1 from private.previews p where p.shop_id = s.id and p.state = 'ready') x
   where x.object = machine_copy.object order by x.rev desc limit 1;
  if v_found is null then
    perform private.refuse(404, 'not_found', 'not found');
  end if;
  return v_found;
end $$;
create or replace function public.reserve_machine(shop_id uuid, secret_hash text, caller_key text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops;
  m private.machines;
begin
  perform private.only_caller('gatekeeper', caller_key);
  if reserve_machine.secret_hash is null or reserve_machine.secret_hash !~ '^[0-9a-f]{64}$' then
    perform private.refuse(422, 'bad_hash', 'the hash of a secret is needed');
  end if;
  select * into s from private.shops t where t.id = reserve_machine.shop_id for update;
  if not found then
    perform private.no_such_shop();
  end if;
  if private.is_over(s) then
    return jsonb_build_object('over', true);               -- an error would take back what `is_over` has just ended
  end if;
  if s.write_place <> 'cloud' then
    perform private.refuse(409, 'place_moved', 'this shop types on its own computer');
  end if;
  select * into m from private.machines t where t.shop_id = s.id and t.fence = s.fence;
  if m.state in ('reserved', 'starting') and m.reserved_at <= clock_timestamp() - (select t.start_time from private.settings t) then
    update private.machines t set state = 'failed', stopped_at = clock_timestamp() where t.reservation_id = m.reservation_id;
    m := null;
  end if;
  if m.state in ('reserved', 'starting', 'ready', 'stopping') then
    return private.machine_view(m) || jsonb_build_object('mustStart', false, 'look', private.has_work(s.id));
  end if;
  update private.shops t set fence = t.fence + 1 where t.id = s.id returning * into s;
  insert into private.machines (shop_id, fence, secret_hash, reserved_at)
  values (s.id, s.fence, decode(reserve_machine.secret_hash, 'hex'), clock_timestamp()) returning * into m;
  return private.machine_view(m) || jsonb_build_object('mustStart', true, 'look', private.has_work(s.id));
end $$;
grant execute on function public.machine_copy(uuid, integer, text, text, text, text) to service_role;

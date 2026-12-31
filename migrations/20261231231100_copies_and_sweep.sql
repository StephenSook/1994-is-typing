-- What the Gatekeeper needs to give a machine the address of a copy, and what the hourly sweep looks for.

-- A machine has no key of AWS. It says who it is, and the Gatekeeper signs an address for this one object.
-- To read: a copy or a side copy of its own shop. To write: a new place in the folder of its own shop.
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

-- Once an hour: the shops where something waits and nobody comes. A phone that is gone cannot ring the bell.
-- A shop that is over ends here, with its open jobs. A paused line waits for its owner, but a job that somebody left active does not.
create function public.open_work(caller_key text, most integer default 50) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops;
begin
  perform private.only_caller('gatekeeper', caller_key);
  for s in select * from private.shops t where t.ends_at <= clock_timestamp()
              and exists (select from private.jobs j where j.shop_id = t.id and j.state in ('waiting', 'typing', 'checking')) order by t.id for update skip locked loop
    perform private.is_over(s);
  end loop;
  return (select coalesce(jsonb_agg(jsonb_build_object('shopId', x.id, 'since', private.utc(x.since), 'waiting', x.waiting) order by x.since), '[]') from (
    select t.id, min(j.made_at) as since, count(*) filter (where j.state = 'waiting') as waiting
      from private.shops t join private.jobs j on j.shop_id = t.id
     where t.write_place = 'cloud' and (t.ends_at is null or t.ends_at > clock_timestamp())
       and (j.state in ('typing', 'checking') or (j.state = 'waiting' and t.paused_reason is null))
     group by t.id order by min(j.made_at) limit least(greatest(most, 1), 200)) x);
end $$;

grant execute on function public.machine_copy(uuid, integer, text, text, text, text), public.open_work(text, integer) to service_role;

-- The only way a visitor changes anything. Each function
--   runs as its owner, with an empty search path and every name written in full,
--   takes POST only, so that a credential can never be used from an address,
--   first asks who is calling, and gives "not found" for a shop that is not theirs,
--   and takes out what the role may not see before it answers.
-- Errors named PT4xx become that HTTP status in the Data API.

-- ---------- who is asking ----------

create function private.credential_hash(credential text) returns bytea
language sql immutable set search_path = '' as $$
  -- The shape first: a very long text is dropped here and never hashed.
  select case when octet_length(credential) = 64 and credential ~ '^[0-9a-f]{64}$'
              then sha256(convert_to(credential, 'UTF8')) end
$$;

-- Every shop this caller may open, with the role in it. The one place that decides this.
create function private.my_shops(credential text) returns table (shop_id uuid, role text)
language sql stable security definer set search_path = '' as $$
  select m.shop_id, m.role from public.members m where m.user_id = (select auth.uid())
  union all
  -- Found by the hash of 244 random bits. Time spent in the index says nothing about the credential.
  select g.shop_id, 'guest' from public.guest_sessions g join public.shops s on s.id = g.shop_id
  where g.credential_hash = private.credential_hash(credential)
    and g.ended_at is null and g.ends_at > now() and s.kind = 'guest' and s.ends_at > now()
$$;

create function private.role_in(shop uuid, credential text) returns text
language sql stable security definer set search_path = '' as $$
  select r.role from private.my_shops(credential) r where r.shop_id = shop limit 1
$$;

create function private.enter(credential text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if coalesce(current_setting('request.method', true), 'POST') <> 'POST' then
    raise sqlstate 'PT405' using message = 'use POST';
  end if;
  if credential is null and (select auth.uid()) is null then
    raise sqlstate 'PT401' using message = 'sign in or open a guest shop';
  end if;
end $$;

create function private.as_uuid(word text) returns uuid
language sql immutable set search_path = '' as $$
  select case when word ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then word::uuid end
$$;

-- The fields of a form that a role may see. A list of what is allowed, so a new field is hidden until it is known.
create function private.seen_fields(form text, who text) returns setof text
language sql stable security definer set search_path = '' as $$
  select f.key from private.form_fields f
  where f.form_id = form and (who in ('owner', 'guest') or (who = 'staff' and not f.hidden_from_staff))
$$;

-- ---------- what a job looks like from outside ----------

create function private.job_view(j public.jobs, who text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', j.id, 'kind', j.kind, 'state', j.state, 'stateVersion', j.state_version, 'reason', j.reason,
    'queuePosition', case when j.state = 'waiting' then
      (select count(*) from public.jobs w where w.shop_id = j.shop_id and w.state = 'waiting' and w.seq < j.seq) end,
    'receipt', case when j.receipt is not null then j.receipt || jsonb_build_object(
      'fields', (select coalesce(jsonb_agg(f.field order by f.n), '[]') from jsonb_array_elements(j.receipt -> 'fields') with ordinality f(field, n)
                 where f.field ->> 'key' in (select private.seen_fields(j.form_id, who))),
      'hidden', exists (select 1 from jsonb_array_elements(j.receipt -> 'fields') f(field)
                        where f.field ->> 'key' not in (select private.seen_fields(j.form_id, who)))) end))
$$;

-- ---------- for visitors ----------

create function public.open_guest_shop() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  credential text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  s private.settings;
  place inet;
  mark bytea;
  shop uuid;
  until timestamptz;
begin
  if coalesce(current_setting('request.method', true), 'POST') <> 'POST' then
    raise sqlstate 'PT405' using message = 'use POST';
  end if;
  select * into s from private.settings;

  -- The edge writes this header itself and drops one sent by a visitor. No header: one place for all of them.
  begin
    place := regexp_replace(current_setting('request.headers', true)::json ->> 'cloudfront-viewer-address', ':[0-9]+$', '')::inet;
    if family(place) = 6 then place := network(set_masklen(place, 64)); end if;   -- one home owns a whole /64
  exception when others then place := null;
  end;
  mark := sha256(s.salt || convert_to(coalesce(host(place), 'unknown'), 'UTF8'));

  perform pg_advisory_xact_lock(1994, 1);     -- one at a time, or two calls take the last place together
  if (select count(*) from private.guest_opens o where o.address_hash = mark and o.at > now() - s.per_address_time) >= s.per_address then
    raise sqlstate 'PT429' using message = 'too many new shops, try again later';
  end if;
  if (select count(*) from private.guest_opens o where o.at > now() - s.for_everyone_time) >= s.for_everyone then
    raise sqlstate 'PT429' using message = 'too many new shops, try again later';
  end if;
  insert into private.guest_opens (address_hash) values (mark);

  until := date_trunc('milliseconds', now() + make_interval(hours => s.guest_hours));
  insert into public.shops (kind, ends_at) values ('guest', until) returning id into shop;
  insert into public.guest_sessions (shop_id, credential_hash, ends_at) values (shop, private.credential_hash(credential), until);

  return jsonb_build_object('shopId', shop, 'guestCredential', credential,
                            'endsAt', to_char(until at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
end $$;

create function public.end_guest_session(guest_credential text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.enter(guest_credential);
  update public.guest_sessions g set ended_at = now()
   where g.credential_hash = private.credential_hash(end_guest_session.guest_credential) and g.ended_at is null and g.ends_at > now();
  if not found then raise sqlstate 'PT404' using message = 'not found'; end if;
  return jsonb_build_object('ended', true);
end $$;

create function public.add_job(job jsonb, guest_credential text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  shop public.shops;
  who text;
  form text := job ->> 'formId';
  asked jsonb := job -> 'values';
  body bytea := sha256(convert_to(job::text, 'UTF8'));
  j public.jobs;
  s private.settings;
begin
  perform private.enter(guest_credential);
  who := private.role_in(private.as_uuid(job ->> 'shopId'), guest_credential);
  if who is null then raise sqlstate 'PT404' using message = 'not found'; end if;

  -- From here on the caller belongs to this shop, so a clear answer gives nothing away.
  if octet_length(job::text) > 20000 then raise sqlstate 'PT413' using message = 'this entry is too long'; end if;
  if private.as_uuid(job ->> 'id') is null or job ->> 'place' is distinct from 'cloud'
     or coalesce(job ->> 'kind', '') not in ('add', 'edit') or form is null or jsonb_typeof(asked) is distinct from 'object' then
    raise sqlstate 'PT422' using message = 'not an entry this shop can take';
  end if;
  -- The same words for a field that does not exist and for one this role may not know about.
  if exists (select 1 from jsonb_object_keys(asked) k(key) where k.key not in (select private.seen_fields(form, who))) then
    raise sqlstate 'PT422' using message = 'this form has no such field';
  end if;

  select * into shop from public.shops t where t.id = private.as_uuid(job ->> 'shopId') for update;
  select * into j from public.jobs t where t.shop_id = shop.id and t.id = private.as_uuid(job ->> 'id');
  if found then
    if j.body_hash <> body then raise sqlstate 'PT409' using message = 'this number was used for another entry'; end if;
    return private.job_view(j, who);
  end if;

  if job ->> 'placeVersion' is distinct from shop.place_version::text then
    raise sqlstate 'PT409' using message = 'the shop works in another place now';
  end if;
  if exists (select 1 from private.form_fields f where f.form_id = form and f.key in (select private.seen_fields(form, who))
             and (jsonb_typeof(asked -> f.key) is distinct from 'string' or length(asked ->> f.key) > f.max_letters
                  or (f.required and btrim(asked ->> f.key) = '') or asked ->> f.key !~ '^[A-Za-z0-9 ]*$')) then
    raise sqlstate 'PT422' using message = 'a field is missing, too long, or has a letter this program cannot type';
  end if;
  select * into s from private.settings;
  if (select count(*) from public.jobs t where t.shop_id = shop.id and t.state = 'waiting') >= s.waiting_jobs then
    raise sqlstate 'PT429' using message = 'the line is full, try again later';
  end if;

  update public.shops t set last_seq = t.last_seq + 1 where t.id = shop.id returning * into shop;
  insert into public.jobs (shop_id, id, seq, kind, form_id, request, body_hash, made_by, state)
  values (shop.id, private.as_uuid(job ->> 'id'), shop.last_seq, job ->> 'kind', form, job, body, (select auth.uid()),
    case when job ->> 'kind' = 'add' or exists (
      select 1 from public.records r where r.shop_id = shop.id and r.form_id = form and r.key = job #>> '{editsRow,key}'
        and r.row_version::text = job #>> '{editsRow,rowVersion}' and r.hash = job #>> '{editsRow,seenHash}')
    then 'waiting' else 'conflict' end)
  returning * into j;
  return private.job_view(j, who);
end $$;

create function public.read_job(job_id uuid, guest_credential text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  view jsonb;
begin
  perform private.enter(guest_credential);
  -- Only the caller's own shops are looked at, so a job of another shop and no job at all take the same road.
  select private.job_view(j, r.role) into view
    from private.my_shops(guest_credential) r join public.jobs j on j.shop_id = r.shop_id and j.id = read_job.job_id
   limit 1;
  if view is null then raise sqlstate 'PT404' using message = 'not found'; end if;
  return view;
end $$;

create function public.find_records(shop_id uuid, form_id text, query text default '', guest_credential text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who text;
  word text := lower(coalesce(find_records.query, ''));
begin
  perform private.enter(guest_credential);
  who := private.role_in(find_records.shop_id, guest_credential);
  if who is null then raise sqlstate 'PT404' using message = 'not found'; end if;
  if length(word) > 200 then raise sqlstate 'PT422' using message = 'use a shorter search'; end if;
  return (
    select coalesce(jsonb_agg(x.line order by x.key), '[]') from (
      select r.key, jsonb_build_object('rev', r.rev, 'formId', r.form_id, 'key', r.key, 'rowVersion', r.row_version,
                                       'hash', r.hash, 'values', seen.fields, 'copy', s.head_sha) as line
        from public.records r
        join public.shops s on s.id = r.shop_id
        left join public.record_private p on p.shop_id = r.shop_id and p.form_id = r.form_id and p.key = r.key and who in ('owner', 'guest')
        cross join lateral (select r."values" || coalesce(p."values", '{}') as fields) seen
       where r.shop_id = find_records.shop_id and r.form_id = find_records.form_id
         -- Only fields this role can see are searched. Otherwise the number of rows gives a hidden value away.
         and (word = '' or exists (select 1 from jsonb_each_text(seen.fields) v where strpos(lower(v.value), word) > 0))
       order by r.key limit 50) x);
end $$;

create function public.pause_line(shop_id uuid, reason text, guest_credential text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who text;
begin
  perform private.enter(guest_credential);
  who := private.role_in(pause_line.shop_id, guest_credential);
  if who is null then raise sqlstate 'PT404' using message = 'not found'; end if;
  if who not in ('owner', 'guest') then raise sqlstate 'PT403' using message = 'only the owner can do this'; end if;
  if coalesce(length(pause_line.reason), 0) not between 1 and 200 then raise sqlstate 'PT422' using message = 'give a short reason'; end if;
  update public.shops t set paused_reason = pause_line.reason where t.id = pause_line.shop_id;
  return jsonb_build_object('shopId', pause_line.shop_id, 'paused', true);
end $$;

-- ---------- for the machine side. Never for a visitor ----------
-- Two locks: only an AWS signature may call them, and the shop's own secret must fit.
-- This `publish` is a stand-in. It has no check row and looks at no file. Task 5 writes the real one.

create function private.holds(shop uuid, fence integer, secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.machines m where m.shop_id = shop and m.fence = holds.fence
                 and m.secret_hash = sha256(convert_to(secret, 'UTF8')))
$$;

create function public.reserve_machine(shop_id uuid, secret_hash text) returns integer
language sql volatile security definer set search_path = '' as $$
  insert into private.machines as m (shop_id, secret_hash) values (reserve_machine.shop_id, decode(reserve_machine.secret_hash, 'hex'))
  on conflict (shop_id) do update set fence = m.fence + 1, secret_hash = excluded.secret_hash
  returning m.fence
$$;

create function public.claim_next(shop_id uuid, fence integer, secret text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  j public.jobs;
begin
  if not private.holds(claim_next.shop_id, claim_next.fence, claim_next.secret) then
    raise sqlstate 'PT403' using message = 'old fence';
  end if;
  update public.jobs t set state = 'typing', state_version = t.state_version + 1, attempt = t.attempt + 1
   where t.shop_id = claim_next.shop_id and t.id = (
     select w.id from public.jobs w join public.shops s on s.id = w.shop_id
      where w.shop_id = claim_next.shop_id and w.state = 'waiting' and s.paused_reason is null order by w.seq limit 1 for update of w)
  returning * into j;
  return case when j.id is null then null else jsonb_build_object('jobId', j.id, 'attempt', j.attempt, 'request', j.request) end;
end $$;

create function public.publish(shop_id uuid, fence integer, secret text, job_id uuid, attempt integer, receipt jsonb, key text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  j public.jobs;
  s public.shops;
  open_values jsonb;
  hidden_values jsonb;
begin
  if not private.holds(publish.shop_id, publish.fence, publish.secret) then raise sqlstate 'PT403' using message = 'old fence'; end if;
  select * into s from public.shops t where t.id = publish.shop_id for update;
  select * into j from public.jobs t where t.shop_id = s.id and t.id = publish.job_id and t.attempt = publish.attempt and t.state in ('typing', 'checking');
  if not found then raise sqlstate 'PT409' using message = 'not a held job'; end if;
  select coalesce(jsonb_object_agg(v.key, v.value) filter (where not f.hidden_from_staff), '{}'),
         jsonb_object_agg(v.key, v.value) filter (where f.hidden_from_staff)
    into open_values, hidden_values
    from jsonb_each_text(j.request -> 'values') v join private.form_fields f on f.form_id = j.form_id and f.key = v.key;
  update public.shops t set head_rev = t.head_rev + 1, head_sha = encode(sha256(convert_to(t.head_sha || j.id, 'UTF8')), 'hex')
   where t.id = s.id returning * into s;
  insert into public.records as r (shop_id, form_id, key, rev, row_version, hash, "values")
  values (s.id, j.form_id, publish.key, s.head_rev, 1, encode(sha256(convert_to(open_values::text, 'UTF8')), 'hex'), open_values)
  on conflict on constraint records_pkey do update   -- by name: the bare columns clash with the arguments
    set rev = excluded.rev, row_version = r.row_version + 1, hash = excluded.hash, "values" = excluded."values";
  if hidden_values is not null then
    insert into public.record_private as p (shop_id, form_id, key, "values") values (s.id, j.form_id, publish.key, hidden_values)
    on conflict on constraint record_private_pkey do update set "values" = excluded."values";
  end if;
  update public.jobs t set state = 'saved', state_version = t.state_version + 1,
         receipt = publish.receipt || jsonb_build_object('jobId', j.id, 'rev', s.head_rev, 'kind', j.kind)
   where t.shop_id = s.id and t.id = j.id returning * into j;
  return jsonb_build_object('state', j.state, 'rev', s.head_rev);
end $$;

-- ---------- grants: who may call what ----------
-- A new function here starts with no execute for anon and authenticated. `public` is taken away all the same.

revoke execute on all functions in schema public, private from public, anon, authenticated;
grant execute on function public.open_guest_shop(), public.end_guest_session(text), public.add_job(jsonb, text), public.read_job(uuid, text),
  public.find_records(uuid, text, text, text), public.pause_line(uuid, text, text) to anon, authenticated;
grant execute on function public.reserve_machine(uuid, text), public.claim_next(uuid, integer, text),
  public.publish(uuid, integer, text, uuid, integer, jsonb, text) to service_role;
-- the probe of the first file stays callable until it is taken away
grant execute on function public.probe_request(), public.probe_slow(text), public.probe_error(text), public.probe_status(text) to anon, authenticated;

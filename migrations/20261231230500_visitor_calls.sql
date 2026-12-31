-- What a phone or a page may ask for. Each function
--   takes POST only, so that a credential never stands in an address,
--   asks first who is calling, and gives "not found" for a shop that is not theirs,
--   and takes out what the role may not see before it answers.

-- ---------- who is asking ----------

create type private.caller as (shop_id uuid, role text, user_id text, session_id uuid);

-- The shops this caller may open, with the role in each. The one place that decides this.
-- Without a shop: a guest key says which one it is, also when the caller has signed in. A key that is over opens nothing then,
-- so what was meant for a guest shop can never reach a real one.
create function private.my_shops(shop uuid, credential text) returns setof private.caller
language sql stable set search_path = '' as $$
  select m.shop_id, m.role, m.user_id, null::uuid
    from private.members m join private.shops s on s.id = m.shop_id
   where m.user_id = (select auth.uid()) and s.kind = 'shop' and case when shop is null then credential is null else m.shop_id = shop end
  union all
  -- Found by the hash of 244 random bits. The time spent in the index says nothing about the credential.
  select g.shop_id, 'guest', null, g.id
    from private.guest_sessions g join private.shops s on s.id = g.shop_id
   where g.credential_hash = private.secret_hash(credential) and (shop is null or g.shop_id = shop)
     and g.ended_at is null and g.ends_at > clock_timestamp() and s.kind = 'guest' and s.ends_at > clock_timestamp()
$$;

create function private.only_post() returns void
language plpgsql stable set search_path = '' as $$
begin
  -- The Data API sets this for each call. A connection that was used before gives '' when nothing is set.
  if coalesce(nullif(current_setting('request.method', true), ''), 'POST') <> 'POST' then
    perform private.refuse(405, 'use_post', 'use POST');
  end if;
end $$;

-- Without a shop it is the only one the caller has. "Not there", "not yours" and "over" end in the same line.
create function private.enter(shop uuid, credential text) returns private.caller
language plpgsql stable set search_path = '' as $$
declare
  found_shops private.caller[];
begin
  perform private.only_post();
  if credential is null and (select auth.uid()) is null then
    perform private.refuse(401, 'no_sign_in', 'sign in or open a guest shop');
  end if;
  select array_agg(m) into found_shops from private.my_shops(shop, credential) m;
  if found_shops is null then
    perform private.refuse(404, 'not_found', 'not found');
  end if;
  if cardinality(found_shops) > 1 then
    perform private.refuse(422, 'which_shop', 'say which shop');
  end if;
  return found_shops[1];
end $$;

create function private.only_owner(who private.caller) returns void
language plpgsql stable set search_path = '' as $$
begin
  if who.role is distinct from 'owner' and who.role is distinct from 'guest' then
    perform private.refuse(403, 'only_the_owner', 'only the owner can do this');
  end if;
end $$;

-- ---------- what a role may see ----------

create function private.newest_form(of_program text, of_form text) returns integer
language sql stable set search_path = '' as $$
  select max(f.version) from private.forms f where f.program_id = of_program and f.form_id = of_form
$$;

-- A list of what is allowed, from the newest form. A field that nobody knows yet stays hidden.
create function private.seen_keys(program text, form text, who text) returns setof text
language sql stable set search_path = '' as $$
  select f.key from private.fields_of(program, form, private.newest_form(program, form)) f where not f.hidden_for ? who
$$;

-- What every role may see. Only this goes into the hash of a record.
create function private.open_keys(program text, form text) returns setof text
language sql stable set search_path = '' as $$
  select f.key from private.fields_of(program, form, private.newest_form(program, form)) f where f.hidden_for = '[]'
$$;

create function private.only_keys(vals jsonb, keys text[]) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(v.key, v.value), '{}') from jsonb_each(vals) v where v.key = any (keys)
$$;

-- ReceiptView of the contract. Never used as proof.
create function private.receipt_view(j private.jobs, who text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
      'jobId', j.id, 'place', j.receipt ->> 'place', 'kind', j.kind, 'rev', j.receipt -> 'rev', 'device', j.device_name,
      'file', j.receipt -> 'file', 'rowsBefore', j.receipt -> 'rowsBefore', 'rowsAfter', j.receipt -> 'rowsAfter', 'ms', j.receipt -> 'ms'))
    || jsonb_build_object('fields', coalesce(x.fields, '[]'), 'hidden', coalesce(x.hidden, false))
  from (select jsonb_agg(jsonb_build_object('key', a.key, 'asked', a.value, 'shown', j.receipt -> 'screenReadback' -> a.key, 'found', j.receipt -> 'found' -> a.key)
                 || case when j.receipt -> 'notSeenOnScreen' ? a.key then '{"notSeenOnScreen": true}'::jsonb else '{}' end
                 order by f.n) filter (where a.key in (select private.seen_keys(s.program_id, j.form_id, who))) as fields,
               bool_or(a.key not in (select private.seen_keys(s.program_id, j.form_id, who))) as hidden
          from private.shops s
          cross join lateral jsonb_each(coalesce(j.receipt -> 'asked', '{}')) a
          left join private.fields_of(s.program_id, j.form_id, j.map_version) f on f.key = a.key
         where s.id = j.shop_id) x
$$;

-- The old screen shows every box. Somebody who may not see one box may not see the screen.
create function private.sees_all(program text, who text) returns boolean
language sql stable set search_path = '' as $$
  select not exists (select from private.forms f cross join lateral jsonb_array_elements(f.form -> 'fields') x(f)
                      where f.program_id = program and f.version = private.newest_form(f.program_id, f.form_id) and x.f -> 'hiddenFor' ? who)
$$;

-- A reason of ours always has a `_` in it. Anything else are the words of the old program, and they can hold a value.
create function private.seen_reason(j private.jobs, who text) returns text
language sql stable set search_path = '' as $$
  select j.reason where j.reason ~ '^[a-z0-9]+(_[a-z0-9]+)+$' or private.sees_all((select s.program_id from private.shops s where s.id = j.shop_id), who)
$$;

-- JobInSnapshot of the contract.
create function private.job_view(j private.jobs, who text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', j.id, 'kind', j.kind, 'state', j.state, 'stateVersion', j.state_version, 'reason', private.seen_reason(j, who),
           'queuePosition', case when j.state = 'waiting' then private.place_in_line(j) end))
         || case when j.receipt is not null then jsonb_build_object('receipt', private.receipt_view(j, who)) else '{}' end
$$;

-- A whole number of JSON, not a text that looks like one, and not below `lowest`.
create function private.is_count(v jsonb, lowest integer default 0) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(v) = 'number' and v #>> '{}' ~ '^[0-9]{1,9}$' and (v #>> '{}')::integer >= lowest, false)
$$;

-- ---------- a new book ----------

-- One record as it stands from now on. What some role may not see is split off here, before the hash is made.
-- A record that comes back gets a higher version than it ever had.
create function private.put_record(shop private.shops, form text, key text, vals jsonb, rev integer) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_open jsonb := private.only_keys(vals, array(select private.open_keys(shop.program_id, form)));
  v_hidden jsonb := vals - array(select jsonb_object_keys(v_open));
  v_version integer := 1 + coalesce((select max(c.row_version) from private.copy_records c
                                      where c.shop_id = shop.id and c.form_id = put_record.form and c.key = put_record.key), 0);
begin
  insert into private.records as r (shop_id, form_id, key, rev, row_version, hash, "values")
  values (shop.id, form, put_record.key, put_record.rev, v_version, private.seen_hash(v_open), v_open)
  on conflict on constraint records_pkey do update
    set rev = excluded.rev, row_version = excluded.row_version, hash = excluded.hash, "values" = excluded."values";
  delete from private.record_private p where p.shop_id = shop.id and p.form_id = put_record.form and p.key = put_record.key;
  if v_hidden <> '{}' then
    insert into private.record_private (shop_id, form_id, key, "values") values (shop.id, form, put_record.key, v_hidden);
  end if;
end $$;

-- The whole book as it stands now, and exactly the jobs that are in it.
create function private.keep_copy(shop uuid, new_rev integer) returns void
language sql volatile set search_path = '' as $$
  insert into private.copy_records (shop_id, rev, form_id, key, changed_rev, row_version, hash, "values", private_values)
  select r.shop_id, new_rev, r.form_id, r.key, r.rev, r.row_version, r.hash, r."values", coalesce(p."values", '{}')
    from private.records r left join private.record_private p using (shop_id, form_id, key) where r.shop_id = shop;
  insert into private.copy_jobs (shop_id, rev, job_id)
  select j.shop_id, new_rev, j.id from private.jobs j where j.shop_id = shop and j.state = 'saved';
$$;

create function private.start_book(shop private.shops) returns void
language plpgsql volatile set search_path = '' as $$
declare
  r private.start_records;
begin
  insert into private.copies (shop_id, rev, sha, object, object_version, kind)
  select shop.id, 0, p.start_sha, p.start_object, p.start_object_version, 'start' from private.programs p where p.id = shop.program_id;
  for r in select * from private.start_records t where t.program_id = shop.program_id loop
    perform private.put_record(shop, r.form_id, r.key, r."values", 0);
  end loop;
  perform private.keep_copy(shop.id, 0);
end $$;

-- ---------- guests ----------

-- The edge writes this header itself and drops one that a visitor sends. No header: one place for all of them.
create function private.address_mark(salt bytea) returns bytea
language plpgsql stable set search_path = '' as $$
declare
  place inet;
begin
  begin
    place := regexp_replace(current_setting('request.headers', true)::json ->> 'cloudfront-viewer-address', ':[0-9]+$', '')::inet;
    if family(place) = 6 then place := network(set_masklen(place, 64)); end if;   -- one home owns a whole /64
  exception when others then
    place := null;
  end;
  return sha256(salt || convert_to(coalesce(host(place), 'unknown'), 'UTF8'));
end $$;

create function public.open_guest_shop() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  t private.settings;
  s private.shops;
  v_credential text := private.new_secret();
  v_mark bytea;
  v_ends timestamptz;
begin
  perform private.only_post();
  select * into strict t from private.settings;
  v_mark := private.address_mark(t.salt);
  perform pg_advisory_xact_lock(1994, 1);                  -- one at a time, or two calls take the last place together
  if (select count(*) from private.guest_opens o where o.address_hash = v_mark and o.at > now() - interval '1 minute') >= t.opens_a_minute
     or (select count(*) from private.guest_opens o where o.address_hash = v_mark and o.at > now() - interval '1 hour') >= t.opens_an_hour
     or (select count(*) from private.guest_opens o where o.at > now() - interval '1 hour') >= t.opens_for_everyone then
    perform private.refuse(429, 'too_many_shops', 'too many new shops, try again later');
  end if;
  insert into private.guest_opens (address_hash) values (v_mark);
  delete from private.guest_opens o where o.at < now() - interval '1 day';

  v_ends := date_trunc('milliseconds', now() + t.guest_time);
  insert into private.shops (kind, program_id, country, time_zone, language, ends_at)
  select 'guest', p.id, 'US', t.guest_time_zone, 'en', v_ends from private.programs p where p.id = t.guest_program
  returning * into s;
  if not found then
    perform private.refuse(503, 'no_program', 'no program is ready');
  end if;
  perform private.start_book(s);
  insert into private.guest_sessions (shop_id, credential_hash, first, ends_at) values (s.id, private.secret_hash(v_credential), true, v_ends);
  return jsonb_build_object('shopId', s.id, 'guestCredential', v_credential, 'endsAt', private.utc(v_ends));
end $$;

-- Ends this one session. The shop and the other phones in it go on.
create function public.end_guest_session(guest_credential text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.only_post();
  update private.guest_sessions g set ended_at = now()
   where g.credential_hash = private.secret_hash(end_guest_session.guest_credential) and g.ended_at is null and g.ends_at > now();
  if not found then
    perform private.refuse(404, 'not_found', 'not found');
  end if;
  return jsonb_build_object('ended', true);
end $$;

-- ---------- one entry ----------

-- The page checks the same. A changed page can send anything.
create function private.check_values(program text, form text, form_version integer, who text, vals jsonb, whole boolean) returns void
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
    elsif whole and not f.is_key and (f.required or not f.hidden_for ? who) then
      -- The machine picks the number of a new record itself. An empty box is sent as "", so a missing one is a mistake.
      perform private.refuse(422, 'missing_field', 'a field is missing');
    end if;
  end loop;
end $$;

-- True while the record is exactly the one the person saw.
create function private.still_the_same(shop uuid, form text, row_seen jsonb) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from private.records r where r.shop_id = shop and r.form_id = form and r.key = row_seen ->> 'key'
                    and r.row_version::text = row_seen ->> 'rowVersion' and r.hash = row_seen ->> 'seenHash')
$$;

-- The book has gone to another place since this job was asked for.
create function private.has_moved(s private.shops, j private.jobs) returns boolean
language sql immutable set search_path = '' as $$ select s.write_place <> 'cloud' or j.request ->> 'placeVersion' is distinct from s.place_version::text $$;

-- What stands in the way of a job: {state, reason}. Null when it may go. Asked when it comes in, and again when it is its turn.
-- `here`: the sessions that are connected to the machine now. Null when nobody asked.
create function private.in_the_way(s private.shops, j private.jobs, here text[] default null) returns text[]
language plpgsql stable set search_path = '' as $$
begin
  if j.attempt >= (select t.tries_in_all from private.settings t) then
    return array['set_aside', 'tried_too_often'];
  elsif private.has_moved(s, j) then
    return array['conflict', 'place_moved'];
  elsif j.kind = 'edit' and not private.still_the_same(s.id, j.form_id, j.request -> 'editsRow') then
    return array['conflict', 'record_moved'];
  elsif j.kind in ('undo', 'restore', 'import') and j.request ->> 'expectedHead' is distinct from s.head_rev::text then
    return array['conflict', 'book_moved'];
  elsif j.kind = 'desk' and here is not null and not j.request ->> 'sessionId' = any (array_remove(here, null)) then
    return array['dropped', 'person_gone'];
  end if;
  return null;
end $$;

-- The one way into the line. The caller has locked the shop and looked for the number already.
create function private.put_in_line(shop private.shops, who private.caller, request jsonb, body_hash bytea) returns private.jobs
language plpgsql volatile set search_path = '' as $$
declare
  j private.jobs;
  v_seq integer;
  v_device uuid := (request ->> 'deviceId')::uuid;
  v_way text[];
begin
  if (select count(*) from private.jobs t where t.shop_id = shop.id and t.state = 'waiting') >= (select t.waiting_jobs from private.settings t) then
    perform private.refuse(429, 'line_is_full', 'the line is full, try again later');
  end if;
  insert into private.devices (shop_id, id) values (shop.id, v_device) on conflict on constraint devices_pkey do nothing;
  update private.shops t set last_seq = t.last_seq + 1 where t.id = shop.id returning t.last_seq into v_seq;
  insert into private.jobs (shop_id, id, seq, kind, form_id, map_version, request, body_hash, state, device_id, device_name, made_by, made_by_session)
  select shop.id, (request ->> 'id')::uuid, v_seq, request ->> 'kind', request ->> 'formId', (request ->> 'formVersion')::integer, request, put_in_line.body_hash,
         'waiting', d.id, d.name, who.user_id, who.session_id
    from private.devices d where d.shop_id = shop.id and d.id = v_device
  returning * into strict j;
  insert into private.wakes (shop_id, job_id) values (shop.id, j.id);
  v_way := private.in_the_way(shop, j);                    -- known already: no machine has to start for it
  if v_way is not null then
    return private.set_state(shop.id, j.id, v_way[1], v_way[2]);
  end if;
  return private.set_state(shop.id, j.id, 'waiting');
end $$;

-- The same number again: the job as it is now. Null when the number is new.
create function private.asked_before(shop uuid, job uuid, body_hash bytea) returns private.jobs
language plpgsql stable set search_path = '' as $$
declare
  j private.jobs;
begin
  select * into j from private.jobs t where t.shop_id = shop and t.id = job;
  if found and j.body_hash <> asked_before.body_hash then
    perform private.refuse(409, 'number_was_used', 'this number was used for another entry');
  end if;
  return j;
end $$;

-- Only `add` and `edit` come in here. Each other kind has a function that knows its rules.
create function public.add_job(job jsonb, guest_credential text default null) returns jsonb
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
  -- Without a shop in the job there is nothing to look for. It must not become "the only shop of this caller".
  who := private.enter(coalesce(v_shop, '00000000-0000-0000-0000-000000000000'), guest_credential);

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
    return private.job_view(j, who.role);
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

  -- Two people finish the same draft. The first one wins, the second one is told.
  if job ? 'draft' then
    select * into d from private.drafts t where t.shop_id = s.id and t.id = private.as_uuid(job #>> '{draft,id}') for update;
    if not found then
      perform private.refuse(422, 'no_such_draft', 'this shop has no such draft');
    end if;
    if d.job_id is not null then
      perform private.refuse(409, 'draft_was_sent', 'somebody sent this draft already');
    end if;
    if d.version::text is distinct from job #>> '{draft,version}' then
      perform private.refuse(409, 'draft_has_changed', 'somebody changed this draft');
    end if;
  end if;

  j := private.put_in_line(s, who, job, v_hash);
  update private.drafts t set job_id = j.id, claimed_by = j.device_id where t.shop_id = s.id and t.id = d.id;
  return private.job_view(j, who.role);
end $$;

-- `null`: this shop has no such number, so the phone may send it again. An error: the caller has no shop (any more).
create function public.read_job(job_id uuid, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  j private.jobs;
  v_role text;
  v_shops private.caller[];
begin
  perform private.only_post();
  if guest_credential is null and (select auth.uid()) is null then
    perform private.refuse(401, 'no_sign_in', 'sign in or open a guest shop');
  end if;
  -- Somebody with two shops may leave the shop out here, because the number of the job says enough.
  select array_agg(m) into v_shops from private.my_shops(read_job.shop_id, guest_credential) m;
  if v_shops is null then
    perform private.refuse(404, 'not_found', 'not found');
  end if;
  select t.* into j from private.jobs t where t.id = read_job.job_id and t.shop_id in (select v.shop_id from unnest(v_shops) v) order by t.made_at limit 1;
  if not found then
    return null;
  end if;
  select v.role into v_role from unnest(v_shops) v where v.shop_id = j.shop_id limit 1;
  return private.job_view(j, v_role);
end $$;

create function public.find_records(shop_id uuid, form_id text, query text default '', guest_credential text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(coalesce(find_records.shop_id, '00000000-0000-0000-0000-000000000000'), guest_credential);
  v_word text := lower(btrim(coalesce(find_records.query, '')));
begin
  if length(v_word) > 200 then
    perform private.refuse(422, 'search_too_long', 'use a shorter search');
  end if;
  return (
    select coalesce(jsonb_agg(x.line order by x.n), '[]') from (
      select row_number() over (order by case when r.key ~ '^[0-9]{1,18}$' then r.key::bigint end, r.key collate "C") as n,
             jsonb_build_object('rev', r.rev, 'formId', r.form_id, 'key', r.key, 'rowVersion', r.row_version, 'hash', r.hash,
                                'values', seen.vals, 'copy', c.sha) as line
        from private.records r
        join private.shops s on s.id = r.shop_id
        join private.copies c on c.shop_id = s.id and c.rev = s.head_rev
        left join private.record_private p on p.shop_id = r.shop_id and p.form_id = r.form_id and p.key = r.key
        cross join lateral (select private.only_keys(r."values" || coalesce(p."values", '{}'),
                                                     array(select private.seen_keys(s.program_id, r.form_id, who.role))) as vals) seen
       where r.shop_id = who.shop_id and r.form_id = find_records.form_id
         -- Only what this role can see is searched. Otherwise the number of rows gives a hidden value away.
         and (v_word = '' or exists (select from jsonb_each_text(seen.vals) v where strpos(lower(v.value), v_word) > 0))
       order by n limit 50) x);
end $$;

grant execute on function public.open_guest_shop(), public.end_guest_session(text), public.add_job(jsonb, text), public.read_job(uuid, text, uuid),
  public.find_records(uuid, text, text, text) to anon, authenticated;

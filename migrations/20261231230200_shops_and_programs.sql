-- The old programs we have, the shops, and who may open them.

-- One row. The numbers for places and money belong to row 8b.
create table private.settings (
  one boolean primary key default true check (one),
  salt bytea not null default private.hash_of(private.new_secret()),
  guest_program text not null default 'sccv',
  guest_time_zone text not null default 'America/New_York',
  guest_time interval not null default '23 hours',        -- the cleaner needs the rest of the 24
  opens_a_minute integer not null default 10,             -- from one address
  opens_an_hour integer not null default 30,              -- from one address
  opens_for_everyone integer not null default 400,        -- in one hour
  waiting_jobs integer not null default 60,               -- in one line
  tries_in_all integer not null default 8,                -- of one job, whatever the reason
  start_time interval not null default '90 seconds',      -- a machine that is not ready by then has failed
  lease_time interval not null default '2 minutes',       -- of the keyboard. The machine renews it while the person is there
  preview_time interval not null default '10 minutes'     -- how long a person may think about an undo
);
insert into private.settings default values;

-- ---------- programs, forms and maps ----------

create table private.programs (
  id text primary key,
  version integer not null,
  manifest jsonb not null,
  start_sha text not null check (start_sha ~ '^[0-9a-f]{64}$'),
  start_object text not null,
  start_object_version text
);

-- A form keeps its version for good. A change is a new version.
create table private.forms (
  program_id text not null references private.programs,
  form_id text not null,
  version integer not null,
  form jsonb not null,
  primary key (program_id, form_id, version)
);

create table private.form_maps (
  program_id text not null,
  form_id text not null,
  version integer not null,
  map jsonb not null,
  primary key (program_id, form_id, version),
  foreign key (program_id, form_id, version) references private.forms
);

-- The records of revision 0, by the names of the form.
create table private.start_records (
  program_id text not null references private.programs,
  form_id text not null,
  key text not null,
  "values" jsonb not null,
  primary key (program_id, form_id, key)
);

-- ---------- shops ----------

create table private.shops (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('shop', 'guest')),
  name text not null default '',
  program_id text not null references private.programs,
  head_rev integer not null default 0,
  fence integer not null default 0,
  write_place text not null default 'cloud' check (write_place in ('cloud', 'old_pc')),
  place_version integer not null default 1,
  country text not null check (country ~ '^[A-Z]{2}$'),
  time_zone text not null,
  language text not null,
  region text not null default 'us-east-1',
  paused_reason text,
  last_seq integer not null default 0,
  last_event integer not null default 0,
  last_lease integer not null default 0,
  ends_at timestamptz,
  made_at timestamptz not null default now(),
  check ((kind = 'guest') = (ends_at is not null))
);

create table private.members (
  shop_id uuid not null references private.shops on delete cascade,
  user_id text not null references auth."user" (id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  primary key (shop_id, user_id)
);
create index members_user on private.members (user_id);

-- One use, five minutes. The token itself is never here, only its hash.
create table private.invitations (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references private.shops on delete cascade,
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  ends_at timestamptz not null,
  used_at timestamptz,
  made_at timestamptz not null default now()
);
create index invitations_shop on private.invitations (shop_id);

create table private.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references private.shops on delete cascade,
  credential_hash bytea not null unique check (octet_length(credential_hash) = 32),
  made_from_invite uuid references private.invitations on delete set null,
  first boolean not null,                                 -- only the first one may end the others
  ends_at timestamptz not null,
  ended_at timestamptz,
  made_at timestamptz not null default now()
);
create unique index guest_sessions_first on private.guest_sessions (shop_id) where first;
create index guest_sessions_shop on private.guest_sessions (shop_id);
create index guest_sessions_invite on private.guest_sessions (made_from_invite);

-- For the limit on new guest shops. A salted hash, never the address.
create table private.guest_opens (
  address_hash bytea not null,
  at timestamptz not null default now()
);
create index guest_opens_address on private.guest_opens (address_hash, at);
create index guest_opens_at on private.guest_opens (at);

alter table private.settings enable row level security;
alter table private.programs enable row level security;
alter table private.forms enable row level security;
alter table private.form_maps enable row level security;
alter table private.start_records enable row level security;
alter table private.shops enable row level security;
alter table private.members enable row level security;
alter table private.invitations enable row level security;
alter table private.guest_sessions enable row level security;
alter table private.guest_opens enable row level security;

-- ---------- a program comes in ----------

-- Our own seed calls this, through the owner's login. `start` is {sha, object, objectVersion, records: [{formId, key, values}]}.
-- The same thing twice changes nothing. Another thing under the same version is refused.
create function private.put_program(manifest jsonb, form jsonb, map jsonb, start jsonb) returns void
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
  insert into private.start_records (program_id, form_id, key, "values")
  select v_program, r ->> 'formId', r ->> 'key', r -> 'values' from jsonb_array_elements(start -> 'records') r
  on conflict on constraint start_records_pkey do nothing;
end $$;

-- The boxes of one form, in their order. `is_key`: the machine picks this number when the request holds none.
create function private.fields_of(of_program text, of_form text, of_version integer)
returns table (n bigint, key text, col text, required boolean, max_bytes integer, choices jsonb, hidden_for jsonb, is_key boolean)
language sql stable set search_path = '' as $$
  select x.n, x.f ->> 'key', x.f #>> '{box,column}', (x.f #>> '{box,required}')::boolean, (x.f #>> '{box,maxBytes}')::integer, x.f #> '{box,choices}', x.f -> 'hiddenFor',
         x.f #>> '{box,column}' = m.map ->> 'keyColumn'
    from private.forms o
    join private.form_maps m using (program_id, form_id, version)
    cross join lateral jsonb_array_elements(o.form -> 'fields') with ordinality x(f, n)
   where o.program_id = of_program and o.form_id = of_form and o.version = of_version
$$;

-- Short test 2e. A first, small version of the tables that hold a shop's work.
-- Rule for all of them: a visitor never writes to a table. Writes go through the functions of the next file.

create schema private;                       -- the Data API serves `public` only

-- ---------- what one shop holds ----------

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('shop', 'guest')),
  program_id text not null default 'sample',
  head_rev integer not null default 0,
  head_sha text not null default repeat('0', 64),
  place_version integer not null default 1,
  last_seq integer not null default 0,
  paused_reason text,
  ends_at timestamptz,                       -- guest shops only
  made_at timestamptz not null default now(),
  check ((kind = 'guest') = (ends_at is not null))
);

create table public.members (
  shop_id uuid not null references public.shops (id) on delete cascade,
  user_id text not null references auth."user" (id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  primary key (shop_id, user_id)
);
create index members_user on public.members (user_id, shop_id);

-- The credential itself is never here. Only its hash.
create table public.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  credential_hash bytea not null unique check (octet_length(credential_hash) = 32),
  first boolean not null default true,
  ends_at timestamptz not null,
  ended_at timestamptz,
  made_at timestamptz not null default now()
);
create index guest_sessions_shop on public.guest_sessions (shop_id);

-- The key is (shop_id, id). With `id` alone, a used number of another shop would answer "taken".
create table public.jobs (
  shop_id uuid not null references public.shops (id) on delete cascade,
  id uuid not null,
  seq integer not null,
  kind text not null check (kind in ('add', 'edit')),
  form_id text not null,
  request jsonb not null,
  body_hash bytea not null,
  state text not null check (state in ('waiting', 'typing', 'checking', 'saved', 'refused', 'conflict', 'unsure', 'set_aside', 'undone', 'dropped')),
  state_version integer not null default 1,
  attempt integer not null default 0,
  reason text,
  receipt jsonb,
  made_by text,                              -- null for a guest
  made_at timestamptz not null default now(),
  primary key (shop_id, id),
  unique (shop_id, seq)
);
create unique index jobs_one_active on public.jobs (shop_id) where state in ('typing', 'checking');

create table public.records (
  shop_id uuid not null references public.shops (id) on delete cascade,
  form_id text not null,
  key text not null,
  rev integer not null,
  row_version integer not null,
  hash text not null,                        -- covers only what every role may see
  "values" jsonb not null,
  primary key (shop_id, form_id, key)
);

-- Fields that staff may not read. Never merged into `records`, never part of its hash.
create table public.record_private (
  shop_id uuid not null,
  form_id text not null,
  key text not null,
  "values" jsonb not null,
  primary key (shop_id, form_id, key),
  foreign key (shop_id, form_id, key) references public.records (shop_id, form_id, key) on delete cascade
);

-- ---------- row level security: which rows ----------

alter table public.shops enable row level security;
alter table public.members enable row level security;
alter table public.guest_sessions enable row level security;
alter table public.jobs enable row level security;
alter table public.records enable row level security;
alter table public.record_private enable row level security;

create policy members_read on public.members for select to authenticated
  using (user_id = (select auth.uid()));
create policy shops_read on public.shops for select to authenticated
  using (id in (select m.shop_id from public.members m where m.user_id = (select auth.uid())));
create policy jobs_read on public.jobs for select to authenticated
  using (shop_id in (select m.shop_id from public.members m where m.user_id = (select auth.uid())));
create policy records_read on public.records for select to authenticated
  using (shop_id in (select m.shop_id from public.members m where m.user_id = (select auth.uid())));
create policy record_private_read on public.record_private for select to authenticated
  using (shop_id in (select m.shop_id from public.members m where m.user_id = (select auth.uid()) and m.role = 'owner'));
-- guest_sessions has no policy: nobody reads it from outside.

-- ---------- grants: which tables and columns ----------

revoke all on public.shops, public.members, public.guest_sessions, public.jobs, public.records, public.record_private
  from public, anon, authenticated;
grant select on public.members, public.records, public.record_private to authenticated;
grant select (id, kind, program_id, head_rev, place_version, paused_reason, ends_at) on public.shops to authenticated;
-- `request` and `receipt` can hold a hidden field, so those two columns are not granted to anyone.
grant select (shop_id, id, seq, kind, form_id, state, state_version, made_at) on public.jobs to authenticated;
-- No insert, update or delete for anyone. Nothing at all for anon.

-- ---------- kept away from the Data API ----------

create table private.form_fields (
  form_id text not null,
  key text not null,
  required boolean not null default false,
  max_letters integer not null,
  hidden_from_staff boolean not null default false,
  primary key (form_id, key)
);
insert into private.form_fields values
  ('customer', 'name', true, 30, false),
  ('customer', 'phone', false, 20, false),
  ('customer', 'credit_limit', false, 10, true);

create table private.machines (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  fence integer not null default 1,
  secret_hash bytea not null
);

-- One row. The numbers are for this test. The real ones belong to Task 8b.
create table private.settings (
  one boolean primary key default true check (one),
  salt bytea not null default sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')),
  guest_hours integer not null default 24,
  per_address integer not null default 12,
  per_address_time interval not null default '1 minute',
  for_everyone integer not null default 400,
  for_everyone_time interval not null default '1 hour',
  waiting_jobs integer not null default 20
);
insert into private.settings default values;

create table private.guest_opens (
  address_hash bytea not null,               -- never the address
  at timestamptz not null default now()
);
create index guest_opens_address on private.guest_opens (address_hash, at);
create index guest_opens_at on private.guest_opens (at);

alter table private.form_fields enable row level security;
alter table private.machines enable row level security;
alter table private.settings enable row level security;
alter table private.guest_opens enable row level security;

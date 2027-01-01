-- The book of a shop, its machines, and what the checker says.

-- ---------- machines ----------

create table private.machines (
  reservation_id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references private.shops on delete cascade,
  fence integer not null,
  machine_id text,
  url text,
  secret_hash bytea not null check (octet_length(secret_hash) = 32),
  state text not null default 'reserved' check (state in ('reserved', 'starting', 'ready', 'stopping', 'stopped', 'failed')),
  reserved_at timestamptz not null default now(),
  started_at timestamptz,
  ready_at timestamptz,
  stopped_at timestamptz,
  unique (shop_id, fence)
);

create table private.keyboards (
  shop_id uuid primary key references private.shops on delete cascade,
  job_id uuid not null,
  holder_session text not null,
  lease integer not null,
  fence integer not null,
  until timestamptz not null,
  given_back_at timestamptz,                              -- the files were frozen then. No key counts after it
  foreign key (shop_id, job_id) references private.jobs on delete cascade
);
create index keyboards_job on private.keyboards (shop_id, job_id);

-- Our own two Lambdas. Each has a key of its own, on top of its AWS signature.
create table private.callers (
  name text primary key check (name in ('gatekeeper', 'checker')),
  key_hash bytea not null check (octet_length(key_hash) = 32)
);

-- ---------- the book ----------

create table private.copies (
  shop_id uuid not null references private.shops on delete cascade,
  rev integer not null check (rev >= 0),
  sha text not null check (sha ~ '^[0-9a-f]{64}$'),
  object text not null,
  object_version text,                                    -- the exact object that the checker read
  parent_rev integer check (parent_rev = rev - 1),
  kind text not null check (kind in ('start', 'add', 'edit', 'desk', 'undo', 'restore', 'import')),
  job_id uuid,
  made_by text,
  at timestamptz not null default now(),
  primary key (shop_id, rev),
  foreign key (shop_id, parent_rev) references private.copies,
  foreign key (shop_id, job_id) references private.jobs on delete cascade,
  check ((rev = 0) = (parent_rev is null))
);
create index copies_job on private.copies (shop_id, job_id);

-- The jobs that are in the book at that revision.
create table private.copy_jobs (
  shop_id uuid not null,
  rev integer not null,
  job_id uuid not null,
  primary key (shop_id, rev, job_id),
  foreign key (shop_id, rev) references private.copies on delete cascade,
  foreign key (shop_id, job_id) references private.jobs on delete cascade
);
create index copy_jobs_job on private.copy_jobs (shop_id, job_id);

-- The whole book at that revision, with the hidden values.
create table private.copy_records (
  shop_id uuid not null,
  rev integer not null,
  form_id text not null,
  key text not null,
  changed_rev integer not null,                           -- the revision that last changed it
  row_version integer not null,
  hash text not null,
  "values" jsonb not null,
  private_values jsonb not null default '{}',
  primary key (shop_id, rev, form_id, key),
  foreign key (shop_id, rev) references private.copies on delete cascade
);
create index copy_records_key on private.copy_records (shop_id, form_id, key, row_version);

-- The book as it stands now.
create table private.records (
  shop_id uuid not null references private.shops on delete cascade,
  form_id text not null,
  key text not null,
  rev integer not null,
  row_version integer not null,
  hash text not null,                                     -- covers only what every role may see
  "values" jsonb not null,
  primary key (shop_id, form_id, key)
);

-- What some role may not see. Never in `records`, and never part of its hash.
create table private.record_private (
  shop_id uuid not null,
  form_id text not null,
  key text not null,
  "values" jsonb not null,
  primary key (shop_id, form_id, key),
  foreign key (shop_id, form_id, key) references private.records on delete cascade
);

-- ---------- the second pair of eyes ----------

-- Only the checker writes here, and only when everything fits. One row for each try.
-- row_changes: {added: [{formId, key, values, other}], changed: [...], deleted: [{formId, key}]}. `values` are by the names of the form.
-- `other` names the changed columns that no box of the form stands for.
create table private.checks (
  shop_id uuid not null,
  job_id uuid not null,
  fence integer not null,
  attempt integer not null,
  parent_rev integer not null,
  parent_sha text not null,
  sha text not null check (sha ~ '^[0-9a-f]{64}$'),
  object text not null,
  object_version text,
  map_version integer,
  request_hash text not null,
  diff jsonb not null,
  row_changes jsonb not null,
  proof jsonb not null,                                   -- the receipt that the checker made by itself
  evidence jsonb not null,                                -- how the reopened record looked. This is the machine's word
  checked_at timestamptz not null default clock_timestamp(),
  primary key (shop_id, job_id, fence, attempt),
  foreign key (shop_id, job_id, fence, attempt) references private.attempts on delete cascade
);

-- A check that failed. Nothing here can ever be published.
create table private.check_failures (
  shop_id uuid not null,
  job_id uuid not null,
  fence integer not null,
  attempt integer not null,
  sha text,
  object text,
  reasons jsonb not null,
  checked_at timestamptz not null default clock_timestamp(),
  primary key (shop_id, job_id, fence, attempt),
  foreign key (shop_id, job_id, fence, attempt) references private.attempts on delete cascade
);

-- What an undo would do, made on a side copy. The person says yes to exactly this.
create table private.previews (
  shop_id uuid not null references private.shops on delete cascade,
  id uuid not null default gen_random_uuid(),
  target_job_id uuid not null,
  expected_head integer not null,
  state text not null default 'asked' check (state in ('asked', 'ready', 'refused')),
  sha text check (sha ~ '^[0-9a-f]{64}$'),
  object text,
  object_version text,
  diff jsonb,
  reason text,
  seen_at timestamptz,                                    -- a person has looked at it
  ends_at timestamptz not null,
  primary key (shop_id, id),
  foreign key (shop_id, target_job_id) references private.jobs on delete cascade,
  check (state <> 'ready' or (sha is not null and object is not null and diff is not null))
);
create index previews_target on private.previews (shop_id, target_job_id);

alter table private.machines enable row level security;
alter table private.keyboards enable row level security;
alter table private.callers enable row level security;
alter table private.copies enable row level security;
alter table private.copy_jobs enable row level security;
alter table private.copy_records enable row level security;
alter table private.records enable row level security;
alter table private.record_private enable row level security;
alter table private.checks enable row level security;
alter table private.check_failures enable row level security;
alter table private.previews enable row level security;

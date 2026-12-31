-- The line. One entry from a phone is one row in `jobs`, for good.

create table private.devices (
  shop_id uuid not null references private.shops on delete cascade,
  id uuid not null,
  name text not null default '' check (length(name) <= 40),
  primary key (shop_id, id)
);

create table private.jobs (
  shop_id uuid not null references private.shops on delete cascade,
  id uuid not null,
  seq integer not null,
  kind text not null check (kind in ('add', 'edit', 'desk', 'undo', 'restore', 'import')),
  form_id text,
  map_version integer,
  request jsonb not null,                                 -- the whole CloudJob. It never changes
  body_hash bytea not null,
  state text not null check (state in ('waiting', 'typing', 'checking', 'saved', 'refused', 'conflict', 'unsure', 'set_aside', 'undone', 'dropped')),
  state_version integer not null default 0,
  reason text,
  fence integer,
  attempt integer not null default 0,
  job_failures integer not null default 0,
  interruptions integer not null default 0,               -- machine losses in a row
  receipt jsonb,                                          -- never erased
  superseded_by_rev integer,                              -- the revision that took it out of the book
  device_id uuid,
  device_name text not null default '',                   -- the name on that day
  made_by text,                                           -- a member. Null for a guest
  made_by_session uuid,                                   -- a guest. Null for a member
  closed_at timestamptz,
  made_at timestamptz not null default now(),
  -- With `id` alone, a number that another shop used would answer "taken".
  primary key (shop_id, id),
  unique (shop_id, seq),
  check ((kind in ('add', 'edit')) = (form_id is not null)),
  check (state not in ('saved', 'undone') or receipt is not null)
);
create unique index jobs_one_active on private.jobs (shop_id) where state in ('typing', 'checking');
create index jobs_waiting on private.jobs (shop_id, seq) where state = 'waiting';

-- One row for each try. The outcome is written once, so nothing is counted twice.
create table private.attempts (
  shop_id uuid not null,
  job_id uuid not null,
  fence integer not null,
  attempt integer not null,
  outcome text check (outcome in ('published', 'refused', 'conflict', 'unsure', 'job_failed', 'machine_failed', 'machine_lost', 'taken_over', 'dropped_try', 'shop_over')),
  started_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  primary key (shop_id, job_id, fence, attempt),
  foreign key (shop_id, job_id) references private.jobs on delete cascade
);

create table private.state_events (
  shop_id uuid not null,
  event_no integer not null,
  job_id uuid not null,
  state_version integer not null,
  body jsonb not null,                                    -- no name and no value of a box
  at timestamptz not null default clock_timestamp(),
  primary key (shop_id, event_no),
  unique (shop_id, job_id, state_version),
  foreign key (shop_id, job_id) references private.jobs on delete cascade
);

-- Written in the same step as the job, so a job without a wake cannot exist.
create table private.wakes (
  shop_id uuid not null,
  job_id uuid not null,
  asked_at timestamptz not null default now(),
  done_at timestamptz,
  primary key (shop_id, job_id),
  foreign key (shop_id, job_id) references private.jobs on delete cascade
);
create index wakes_open on private.wakes (asked_at) where done_at is null;

create table private.drafts (
  shop_id uuid not null references private.shops on delete cascade,
  id uuid not null,
  version integer not null default 1,
  form_id text not null,
  form_version integer not null,
  "values" jsonb not null,
  made_by text,
  made_by_session uuid,
  claimed_by uuid,                                        -- the device that finished it
  job_id uuid,
  made_at timestamptz not null default now(),
  primary key (shop_id, id),
  foreign key (shop_id, job_id) references private.jobs on delete cascade
);
create index drafts_job on private.drafts (shop_id, job_id);

alter table private.devices enable row level security;
alter table private.jobs enable row level security;
alter table private.attempts enable row level security;
alter table private.state_events enable row level security;
alter table private.wakes enable row level security;
alter table private.drafts enable row level security;

-- ---------- the only two ways a job changes ----------

-- The caller holds the lock on the shop. The version, the event and the wake can then never be forgotten.
create function private.set_state(shop uuid, job uuid, new_state text, why text default null) returns private.jobs
language plpgsql volatile set search_path = '' as $$
declare
  j private.jobs;
  v_event integer;
  v_rev integer;
begin
  update private.jobs t set state = new_state, reason = why, state_version = t.state_version + 1
   where t.shop_id = shop and t.id = job returning * into strict j;
  update private.shops s set last_event = s.last_event + 1 where s.id = shop returning s.last_event, s.head_rev into v_event, v_rev;
  insert into private.state_events (shop_id, event_no, job_id, state_version, body)
  values (shop, v_event, job, j.state_version, jsonb_build_object('id', j.id, 'kind', j.kind, 'state', j.state, 'stateVersion', j.state_version, 'rev', v_rev)
          || case when j.state = 'waiting' then jsonb_build_object('queuePosition', private.place_in_line(j)) else '{}' end);
  -- A job that waits always has an open wake, also when it comes back into the line.
  update private.wakes w set done_at = case when j.state <> 'waiting' then now() end where w.shop_id = shop and w.job_id = job and (w.done_at is null) <> (j.state = 'waiting');
  return j;
end $$;

-- 0 is next.
create function private.place_in_line(j private.jobs) returns bigint
language sql stable set search_path = '' as $$
  select count(*) from private.jobs w where w.shop_id = j.shop_id and w.state = 'waiting' and w.seq < j.seq
$$;

-- False when this try has an outcome already.
create function private.end_attempt(j private.jobs, how text) returns boolean
language plpgsql volatile set search_path = '' as $$
begin
  update private.attempts a set outcome = how, ended_at = clock_timestamp()
   where a.shop_id = j.shop_id and a.job_id = j.id and a.fence = j.fence and a.attempt = j.attempt and a.outcome is null;
  return found;
end $$;

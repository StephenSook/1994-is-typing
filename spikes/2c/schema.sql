-- The save rules of docs/plan/DATABASE.md, only as far as an `add` needs them. This is the test's own
-- schema, not migrations/. Left out: members, guests, records, copy_records, drafts, leases, undo, restore.
create table shops (
  id uuid primary key,
  head_rev int not null default 0,
  fence int not null default 0,
  paused_reason text
);
create table machines (
  reservation_id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops,
  fence int not null,
  secret_hash bytea not null,
  state text not null default 'starting' check (state in ('starting', 'ready', 'stopped')),
  ready_at timestamptz,
  unique (shop_id, fence)
);
create table jobs (
  shop_id uuid not null references shops,
  id uuid not null,
  seq bigint generated always as identity,
  request jsonb not null,
  map_version int not null default 1,
  body_hash text not null,
  state text not null default 'waiting'
    check (state in ('waiting', 'typing', 'checking', 'saved', 'refused', 'conflict', 'unsure', 'set_aside')),
  fence int,
  attempt int not null default 0,
  job_failures int not null default 0,
  interruptions int not null default 0,
  receipt jsonb,
  reason text,
  state_version int not null default 1,
  primary key (shop_id, id)
);
create unique index one_active_job on jobs (shop_id) where state in ('typing', 'checking');
-- One row for each try. The outcome is written once and never again, so nothing is counted twice.
create table attempts (
  shop_id uuid not null,
  job_id uuid not null,
  fence int not null,
  attempt int not null,
  outcome text,
  started_at timestamptz not null default clock_timestamp(),
  ended_at timestamptz,
  primary key (shop_id, job_id, fence, attempt),
  foreign key (shop_id, job_id) references jobs
);
create table copies (
  shop_id uuid not null references shops,
  rev int not null,
  parent_rev int,
  sha text not null,
  object text not null,
  job_id uuid,
  primary key (shop_id, rev),
  unique (shop_id, object),
  foreign key (shop_id, parent_rev) references copies
);
create table copy_jobs (
  shop_id uuid not null,
  rev int not null,
  job_id uuid not null,
  primary key (shop_id, rev, job_id),
  foreign key (shop_id, rev) references copies,
  foreign key (shop_id, job_id) references jobs
);
create table checks (
  shop_id uuid not null,
  job_id uuid not null,
  fence int not null,
  attempt int not null,
  parent_rev int not null,
  parent_sha text not null,
  sha text not null,
  object text not null,
  request_hash text not null,
  map_version int not null,
  ok boolean not null,
  result jsonb not null,
  evidence jsonb not null,
  at timestamptz not null default clock_timestamp(),
  primary key (shop_id, job_id, fence, attempt),
  foreign key (shop_id, job_id, fence, attempt) references attempts
);
create table state_events (
  shop_id uuid not null,
  event_no bigint generated always as identity,
  job_id uuid not null,
  state text not null,
  state_version int not null,
  at timestamptz not null default clock_timestamp(),
  primary key (shop_id, event_no),
  unique (shop_id, job_id, state_version)
);

-- Every change of a job goes through here, so the version and the event can never be forgotten.
create function set_state(j jobs, p_state text, p_reason text default null) returns void language sql as $$
  update jobs set state = p_state, reason = p_reason, state_version = state_version + 1 where shop_id = j.shop_id and id = j.id;
  insert into state_events (shop_id, job_id, state, state_version)
    select shop_id, id, state, state_version from jobs where shop_id = j.shop_id and id = j.id;
$$;

create function end_attempt(j jobs, p_outcome text) returns boolean language plpgsql as $$
begin
  update attempts set outcome = p_outcome, ended_at = clock_timestamp()
    where shop_id = j.shop_id and job_id = j.id and fence = j.fence and attempt = j.attempt and outcome is null;
  return found;
end $$;

-- Is this the machine that holds the shop now? It also locks the shop, so two calls never cross.
create function hold(p_shop uuid, p_fence int, p_secret text) returns shops language plpgsql as $$
declare s shops;
begin
  select * into s from shops where id = p_shop for update;
  if s.id is null or s.fence <> p_fence or not exists (
    select from machines where shop_id = p_shop and fence = p_fence and state <> 'stopped'
      and secret_hash = sha256(convert_to(p_secret, 'UTF8')))
  then raise exception 'old fence' using errcode = 'PL001';
  end if;
  return s;
end $$;

-- The job this machine has in its hands, under exactly this try.
create function held_job(p_shop uuid, p_job uuid, p_fence int, p_attempt int) returns jobs language plpgsql as $$
declare j jobs;
begin
  select * into j from jobs where shop_id = p_shop and id = p_job for update;
  if j.id is null or j.fence is distinct from p_fence or j.attempt <> p_attempt then
    raise exception 'not your attempt' using errcode = 'PL002';
  end if;
  return j;
end $$;

create function job_view(p_shop uuid, p_job uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('id', id, 'state', state, 'attempt', attempt, 'stateVersion', state_version, 'receipt', receipt, 'reason', reason)
    from jobs where shop_id = p_shop and id = p_job;
$$;

---- the phone ----
create function add_job(p_shop uuid, p_job uuid, p_request jsonb) returns jsonb language plpgsql as $$
declare h text := encode(sha256(convert_to(p_request::text, 'UTF8')), 'hex'); j jobs;
begin
  perform from shops where id = p_shop for update;
  select * into j from jobs where shop_id = p_shop and id = p_job;
  if j.id is null then
    insert into jobs (shop_id, id, request, body_hash) values (p_shop, p_job, p_request, h);
    insert into state_events (shop_id, job_id, state, state_version) values (p_shop, p_job, 'waiting', 1);
  elsif j.body_hash <> h then
    raise exception 'this number belongs to another request' using errcode = 'PL003';
  end if;
  return job_view(p_shop, p_job);
end $$;

---- the Gatekeeper ----
create function reserve_machine(p_shop uuid, p_secret_hash bytea) returns jsonb language plpgsql as $$
declare s shops; m machines;
begin
  select * into s from shops where id = p_shop for update;
  select * into m from machines where shop_id = p_shop and fence = s.fence and state <> 'stopped';
  if m.reservation_id is not null then
    return jsonb_build_object('reservation', m.reservation_id, 'fence', m.fence, 'mustStart', false);
  end if;
  update shops set fence = fence + 1 where id = p_shop returning * into s;
  insert into machines (shop_id, fence, secret_hash) values (p_shop, s.fence, p_secret_hash) returning * into m;
  return jsonb_build_object('reservation', m.reservation_id, 'fence', m.fence, 'mustStart', true);
end $$;

-- After AWS says the machine stopped. Asked twice, or asked after a takeover, it counts nothing.
create function machine_lost(p_reservation uuid) returns jsonb language plpgsql as $$
declare m machines; j jobs; counted boolean := false;
begin
  perform from shops where id = (select shop_id from machines where reservation_id = p_reservation) for update;
  update machines set state = 'stopped' where reservation_id = p_reservation returning * into m;
  select * into j from jobs where shop_id = m.shop_id and fence = m.fence and state in ('typing', 'checking') for update;
  if j.id is not null and end_attempt(j, 'machine_lost') then
    counted := true;
    update jobs set interruptions = interruptions + 1 where shop_id = j.shop_id and id = j.id returning * into j;
    if j.interruptions >= 3 then
      perform set_state(j, 'set_aside', 'the machine stopped three times in a row on this job');
    end if;
  end if;
  return jsonb_build_object('counted', counted);
end $$;

---- the machine ----
create function machine_ready(p_shop uuid, p_fence int, p_secret text, p_rev int, p_sha text) returns void language plpgsql as $$
declare s shops := hold(p_shop, p_fence, p_secret);
begin
  if not exists (select from copies where shop_id = p_shop and rev = s.head_rev and rev = p_rev and sha = p_sha) then
    raise exception 'wrong book' using errcode = 'PL004';
  end if;
  update machines set state = 'ready', ready_at = coalesce(ready_at, clock_timestamp()) where shop_id = p_shop and fence = p_fence;
end $$;

-- The check of the present try is part of the answer: without it a runner that lost the checker's reply cannot go on.
create function read_head(p_shop uuid, p_fence int, p_secret text, p_job uuid default null) returns jsonb language plpgsql as $$
declare s shops := hold(p_shop, p_fence, p_secret);
begin
  return (select jsonb_build_object('rev', c.rev, 'sha', c.sha, 'object', c.object, 'job', job_view(p_shop, p_job),
      'check', (select jsonb_build_object('ok', k.ok, 'sha', k.sha, 'object', k.object, 'result', k.result)
        from checks k join jobs j on j.shop_id = k.shop_id and j.id = k.job_id and j.fence = k.fence and j.attempt = k.attempt
        where k.shop_id = p_shop and k.job_id = p_job))
    from copies c where c.shop_id = p_shop and c.rev = s.head_rev);
end $$;

create function claim_next(p_shop uuid, p_fence int, p_secret text) returns jsonb language plpgsql as $$
declare s shops := hold(p_shop, p_fence, p_secret); j jobs; k checks; head copies;
begin
  select * into j from jobs where shop_id = p_shop and state in ('typing', 'checking') for update;
  if j.id is not null then
    perform end_attempt(j, 'taken_over');
    -- A finished check is worth keeping only while the book has not moved under it.
    select * into k from checks where shop_id = p_shop and job_id = j.id and fence = j.fence and attempt = j.attempt
      and ok and parent_rev = s.head_rev and request_hash = j.body_hash and map_version = j.map_version;
  elsif s.paused_reason is null then
    select * into j from jobs where shop_id = p_shop and state = 'waiting' order by seq limit 1 for update;
  end if;
  if j.id is null then
    return null;
  end if;
  update jobs set fence = p_fence, attempt = attempt + 1 where shop_id = p_shop and id = j.id returning * into j;
  perform set_state(j, case when k.job_id is null then 'typing' else 'checking' end);
  insert into attempts (shop_id, job_id, fence, attempt) values (p_shop, j.id, p_fence, j.attempt);
  select * into head from copies where shop_id = p_shop and rev = s.head_rev;
  return jsonb_build_object('job', j.id, 'attempt', j.attempt, 'request', j.request, 'mapVersion', j.map_version,
    'parentRev', head.rev, 'parentSha', head.sha,
    'check', case when k.job_id is not null then jsonb_build_object('sha', k.sha, 'object', k.object, 'parentRev', k.parent_rev,
      'parentSha', k.parent_sha, 'evidence', k.evidence) end);
end $$;

create function start_checking(p_shop uuid, p_fence int, p_secret text, p_job uuid, p_attempt int) returns void language plpgsql as $$
declare s shops := hold(p_shop, p_fence, p_secret); j jobs := held_job(p_shop, p_job, p_fence, p_attempt);
begin
  if j.state = 'typing' then
    perform set_state(j, 'checking');
  elsif j.state <> 'checking' then
    raise exception 'this job is %', j.state using errcode = 'PL005';
  end if;
end $$;

-- The only way the book ever changes. Head, job, receipt, list of jobs and event move together or not at all.
create function publish(p_shop uuid, p_fence int, p_secret text, p_job uuid, p_attempt int, p_parent_rev int, p_sha text, p_draft jsonb)
returns jsonb language plpgsql as $$
declare s shops := hold(p_shop, p_fence, p_secret); j jobs := held_job(p_shop, p_job, p_fence, p_attempt); k checks; asked jsonb; proof jsonb;
begin
  if j.state = 'saved' then
    return job_view(p_shop, p_job);
  elsif j.state <> 'checking' then
    raise exception 'this job is %', j.state using errcode = 'PL005';
  end if;
  if s.head_rev <> p_parent_rev then
    raise exception 'the book moved' using errcode = 'PL006';
  end if;
  select * into k from checks where shop_id = p_shop and job_id = p_job and fence = p_fence and attempt = p_attempt;
  if k.job_id is null or not k.ok or k.sha <> p_sha or k.parent_rev <> p_parent_rev or k.request_hash <> j.body_hash
    or k.map_version <> j.map_version
    or k.parent_sha <> (select sha from copies where shop_id = p_shop and rev = s.head_rev)
  then raise exception 'no matching check' using errcode = 'PL007';
  end if;
  asked := j.request -> 'values';
  if asked is distinct from k.result -> 'asked' or asked is distinct from k.result -> 'found'
    or k.result -> 'askedBytes' is distinct from k.result -> 'foundBytes'
    or asked is distinct from p_draft -> 'screenReadback'
    or k.result ->> 'rowKey' is distinct from p_draft ->> 'screenRowKey'
    or (k.result ->> 'rowsAfter')::int <> (k.result ->> 'rowsBefore')::int + 1
    or p_draft ->> 'jobId' is distinct from p_job::text or p_draft ->> 'sha' is distinct from p_sha
    or (p_draft ->> 'parentRev')::int is distinct from p_parent_rev
  then raise exception 'asked, screen and file do not agree' using errcode = 'PL008';
  end if;
  -- What the file holds comes from the checker. The machine's word is only what its screen showed.
  proof := p_draft || jsonb_build_object('shopId', p_shop, 'rev', s.head_rev + 1, 'kind', 'add', 'asked', asked, 'found', k.result -> 'found',
    'askedBytes', k.result -> 'askedBytes', 'foundBytes', k.result -> 'foundBytes', 'file', k.result -> 'file',
    'changedRowKey', k.result -> 'rowKey', 'fileRowKey', k.result -> 'rowKey', 'rowsBefore', k.result -> 'rowsBefore',
    'rowsAfter', k.result -> 'rowsAfter', 'otherFilesChanged', k.result -> 'otherFilesChanged', 'oldRowsSame', true);
  insert into copies (shop_id, rev, parent_rev, sha, object, job_id) values (p_shop, s.head_rev + 1, s.head_rev, p_sha, k.object, p_job);
  update shops set head_rev = head_rev + 1 where id = p_shop;
  update jobs set receipt = proof, interruptions = 0 where shop_id = p_shop and id = p_job;
  perform set_state(j, 'saved');
  perform end_attempt(j, 'published');
  insert into copy_jobs (shop_id, rev, job_id) select p_shop, s.head_rev + 1, id from jobs where shop_id = p_shop and state = 'saved';
  return job_view(p_shop, p_job);
end $$;

create function give_up(p_shop uuid, p_fence int, p_secret text, p_job uuid, p_attempt int, p_state text, p_reason text)
returns jsonb language plpgsql as $$
declare s shops := hold(p_shop, p_fence, p_secret); j jobs := held_job(p_shop, p_job, p_fence, p_attempt);
begin
  if p_state not in ('refused', 'conflict', 'unsure') then
    raise exception 'only refused, conflict or unsure' using errcode = 'PL009';
  end if;
  if end_attempt(j, p_state) then
    update jobs set interruptions = 0 where shop_id = p_shop and id = p_job;
    perform set_state(j, p_state, p_reason);
  end if;
  return job_view(p_shop, p_job);
end $$;

create function report_failure(p_shop uuid, p_fence int, p_secret text, p_job uuid, p_attempt int, p_cause text, p_reason text)
returns jsonb language plpgsql as $$
declare s shops := hold(p_shop, p_fence, p_secret); j jobs := held_job(p_shop, p_job, p_fence, p_attempt);
begin
  if p_cause not in ('job', 'machine') then
    raise exception 'the cause is job or machine' using errcode = 'PL009';
  end if;
  if end_attempt(j, p_cause || '_failed') then
    update jobs set job_failures = job_failures + (p_cause = 'job')::int,
        interruptions = case when p_cause = 'job' then 0 else interruptions + 1 end
      where shop_id = p_shop and id = p_job returning * into j;
    perform set_state(j, case when j.job_failures >= 2 or j.interruptions >= 3 then 'set_aside' else 'waiting' end, p_reason);
  end if;
  return job_view(p_shop, p_job);
end $$;

---- the checker ----
create function check_job(p_shop uuid, p_job uuid, p_fence int, p_attempt int) returns jsonb language plpgsql as $$
declare s shops; j jobs;
begin
  select * into s from shops where id = p_shop for update;
  if s.fence is distinct from p_fence then
    raise exception 'old fence' using errcode = 'PL001';
  end if;
  j := held_job(p_shop, p_job, p_fence, p_attempt);
  return (select jsonb_build_object('request', j.request, 'requestHash', j.body_hash, 'mapVersion', j.map_version,
    'parentRev', rev, 'parentSha', sha, 'parentObject', object) from copies where shop_id = p_shop and rev = s.head_rev);
end $$;

create function write_check(p_shop uuid, p_job uuid, p_fence int, p_attempt int, p_check jsonb) returns boolean language plpgsql as $$
declare now_is jsonb := check_job(p_shop, p_job, p_fence, p_attempt);
begin
  if now_is ->> 'parentRev' <> p_check ->> 'parentRev' then
    raise exception 'the book moved' using errcode = 'PL006';
  end if;
  insert into checks (shop_id, job_id, fence, attempt, parent_rev, parent_sha, sha, object, request_hash, map_version, ok, result, evidence)
    values (p_shop, p_job, p_fence, p_attempt, (p_check ->> 'parentRev')::int, p_check ->> 'parentSha', p_check ->> 'sha', p_check ->> 'object',
      p_check ->> 'requestHash', (p_check ->> 'mapVersion')::int, (p_check ->> 'ok')::boolean, p_check -> 'result', p_check -> 'evidence')
    on conflict do nothing;
  return found;
end $$;

-- Nobody touches a table. Each side gets its own functions and nothing else.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('alter function %s security definer set search_path = public, pg_temp', f.name);
    execute format('revoke all on function %s from public', f.name);
    if f.proname in ('machine_ready', 'read_head', 'claim_next', 'start_checking', 'publish', 'give_up', 'report_failure') then
      execute format('grant execute on function %s to machine', f.name);
    elsif f.proname in ('check_job', 'write_check') then
      execute format('grant execute on function %s to checker', f.name);
    end if;
  end loop;
end $$;

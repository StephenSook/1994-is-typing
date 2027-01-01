-- What nobody can find out after a save, and one runner for each try.
-- From docs/plan/CONTRACT.md "Before the next live save" and the points 18, 66, 71 and 74 of docs/plan/DATABASE.md.

alter table private.machines add column runner integer not null default 0 check (runner >= 0);     -- the highest one that said "ready" here. It counts inside one fence
alter table private.attempts add column runner integer, add column machine_days jsonb, add column steps jsonb;
comment on column private.attempts.machine_days is 'the day of the old computer when the typing began and when the files were taken out: {start, end}, as YYYYMMDD';
comment on column private.attempts.steps is 'the steps of the map that were typed, without a value';
-- `row_changes` is the raw rows by the columns of the file. `records` is the same rows by the boxes of the form, and only that is published.
alter table private.checks add column records jsonb not null, add column other_rows jsonb, add column grew jsonb, add column notes jsonb not null default '{}';
comment on column private.checks.notes is 'what else the checker found and did not refuse: repaired, changedNotRead, deletedPlaces, notInIndex';
-- The map that the checker uses for a job without a form of its own.
alter table private.programs add column checker_form text, add column checker_map_version integer,
  add constraint programs_checker_map foreign key (id, checker_form, checker_map_version) references private.form_maps (program_id, form_id, version);
create index programs_checker on private.programs (id, checker_form, checker_map_version);
alter table private.jobs add column program_version integer, add column map_form text;

-- Our own seed calls this, through the owner's login. `start` is {sha, object, objectVersion, records: [{formId, key, values}]}.
-- The same thing twice changes nothing. Another thing under the same version is refused.
create or replace function private.put_program(manifest jsonb, form jsonb, map jsonb, start jsonb) returns void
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
  -- The first form that comes in also serves the jobs that have none: a visit at the desk, a restore, an import.
  update private.programs p set checker_form = v_form, checker_map_version = v_version where p.id = v_program and p.checker_form is null;
  insert into private.start_records (program_id, form_id, key, "values")
  select v_program, r ->> 'formId', r ->> 'key', r -> 'values' from jsonb_array_elements(start -> 'records') r
  on conflict on constraint start_records_pkey do nothing;
end $$;

-- ---------- one runner ----------

drop function private.as_machine(uuid, integer, text, text[]);
-- The one place that decides if a machine is heard. It gives back the shop, held until the end of the call.
-- A wrong secret, an old fence, an old runner, a stopped machine and no such shop get the same words.
create function private.as_machine(shop uuid, fence integer, secret text, runner integer, in_states text[] default '{ready,stopping}') returns private.shops
language plpgsql volatile set search_path = '' as $$
declare
  s private.shops;
  v_hash bytea := private.secret_hash(secret);
begin
  perform private.only_post();
  -- First without the lock, so that a stranger cannot make a shop wait.
  if exists (select from private.machines m where m.shop_id = shop and m.fence = as_machine.fence and m.secret_hash = v_hash) then
    select * into s from private.shops t where t.id = shop for update;
    if exists (select from private.machines m where m.shop_id = s.id and m.fence = s.fence and m.fence = as_machine.fence and m.state = any (in_states)
        -- A lower number is an old runner, and it has stopped. A higher one is new: it may look and say "ready", and nothing else before that.
        and (m.runner = as_machine.runner or (m.runner < as_machine.runner and 'reserved' = any (in_states)))) then
      return s;
    end if;
  end if;
  perform private.refuse(403, 'old_fence', 'another machine has this shop now');
end $$;

drop function public.machine_ready(uuid, integer, text, uuid, integer, text, integer);
-- It has loaded a book. Only the present one counts.
create function public.machine_ready(shop_id uuid, fence integer, secret text, runner integer, reservation_id uuid, loaded_rev integer, loaded_sha text, manifest_version integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(machine_ready.shop_id, machine_ready.fence, machine_ready.secret, machine_ready.runner, '{reserved,starting,ready}');
  c private.copies := private.head_of(s);
begin
  if loaded_rev is distinct from c.rev or loaded_sha is distinct from c.sha
     or not exists (select from private.programs p where p.id = s.program_id and p.version = machine_ready.manifest_version) then
    perform private.refuse(409, 'wrong_book', 'this is not the present book or program');
  end if;
  update private.machines m set state = 'ready', runner = machine_ready.runner, ready_at = coalesce(m.ready_at, clock_timestamp())
   where m.shop_id = s.id and m.fence = s.fence and m.reservation_id = machine_ready.reservation_id and machine_ready.runner >= 1;
  if not found then
    perform private.refuse(403, 'old_fence', 'another machine has this shop now');
  end if;
  -- A job may have come in while it was starting, so it is told to look.
  return jsonb_build_object('state', 'ready', 'rev', c.rev, 'look', private.has_work(s.id));
end $$;

drop function public.read_head(uuid, integer, text, uuid);
-- Changes nothing. After a lost answer the machine asks this before it types anything.
create function public.read_head(shop_id uuid, fence integer, secret text, runner integer, job_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(read_head.shop_id, read_head.fence, read_head.secret, read_head.runner, '{reserved,starting,ready,stopping}');
  c private.copies := private.head_of(s);
  j private.jobs;
begin
  select * into j from private.jobs t where t.shop_id = s.id and t.id = read_head.job_id;
  return jsonb_build_object('rev', c.rev, 'sha', c.sha, 'object', c.object, 'objectVersion', c.object_version, 'programId', s.program_id,
      'manifestVersion', (select p.version from private.programs p where p.id = s.program_id), 'timeZone', s.time_zone, 'paused', s.paused_reason is not null)
    || case when j.id is null then '{}' else jsonb_build_object('job', private.job_now(j),
      'check', (select private.check_view(k) from private.checks k where k.shop_id = s.id and k.job_id = j.id and k.fence = j.fence and k.attempt = j.attempt),
      'failed', (select f.reasons from private.check_failures f where f.shop_id = s.id and f.job_id = j.id and f.fence = j.fence and f.attempt = j.attempt)) end;
end $$;

-- What goes with a try. The same again when the first answer got lost.
create function private.try_view(s private.shops, j private.jobs) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  c private.copies := private.head_of(s);
  v_more jsonb := '{}';
begin
  if j.kind = 'desk' and j.state = 'typing' then
    select jsonb_build_object('lease', b.lease, 'until', private.utc(b.until)) into strict v_more from private.keyboards b where b.shop_id = s.id;
  elsif j.kind = 'restore' then
    select jsonb_build_object('target', jsonb_build_object('rev', t.rev, 'sha', t.sha, 'object', t.object, 'objectVersion', t.object_version)) into strict v_more
      from private.copies t where t.shop_id = s.id and t.rev = (j.request ->> 'targetRev')::integer;
  elsif j.kind = 'undo' then
    select jsonb_build_object('preview', jsonb_build_object('sha', p.sha, 'object', p.object, 'objectVersion', p.object_version)) into strict v_more
      from private.previews p where p.shop_id = s.id and p.id = (j.request ->> 'previewId')::uuid;
  end if;
  if j.state = 'checking' then
    -- Nothing is typed again. The stored copy of the try before goes to the checker once more, under the new number.
    v_more := v_more || coalesce((select jsonb_build_object('takeOver', private.check_view(k) || jsonb_build_object('machineDays', a.machine_days))
      from private.checks k join private.attempts a on a.shop_id = k.shop_id and a.job_id = k.job_id and a.fence = k.fence and a.attempt = k.attempt
     where k.shop_id = s.id and k.job_id = j.id and k.attempt = j.attempt - 1), '{}');
  end if;
  return private.job_now(j) || v_more || jsonb_build_object(
    'request', j.request, 'mapVersion', j.map_version, 'timeZone', s.time_zone,
    'map', (select m.map from private.form_maps m where m.program_id = s.program_id and m.form_id = j.map_form and m.version = j.map_version),
    'parentRev', c.rev, 'parentSha', c.sha, 'parentObject', c.object, 'parentObjectVersion', c.object_version);
end $$;

-- A new try of this job, by the runner that this machine has now.
create or replace function private.begin_try(s private.shops, j private.jobs, new_state text) returns jsonb
language plpgsql volatile set search_path = '' as $$
begin
  update private.jobs t set fence = s.fence, attempt = t.attempt + 1 where t.shop_id = s.id and t.id = j.id returning * into strict j;
  insert into private.attempts (shop_id, job_id, fence, attempt, runner)
  select s.id, j.id, j.fence, j.attempt, m.runner from private.machines m where m.shop_id = s.id and m.fence = s.fence;
  j := private.set_state(s.id, j.id, new_state);
  if j.kind = 'desk' and new_state = 'typing' then
    update private.shops t set last_lease = t.last_lease + 1 where t.id = s.id returning * into s;
    insert into private.keyboards (shop_id, job_id, holder_session, lease, fence, until)
    select s.id, j.id, j.request ->> 'sessionId', s.last_lease, s.fence, clock_timestamp() + t.lease_time from private.settings t
    on conflict on constraint keyboards_pkey do update set job_id = excluded.job_id, holder_session = excluded.holder_session, lease = excluded.lease,
      fence = excluded.fence, until = excluded.until, given_back_at = null;
  end if;
  return private.try_view(s, j);
end $$;

drop function public.claim_next(uuid, integer, text, text[]);
-- One job, or null. A job that somebody left active comes first, also while the line is paused.
-- `here`: the sessions that are connected now. A desk job of somebody who has gone is dropped.
create function public.claim_next(shop_id uuid, fence integer, secret text, runner integer, here text[] default '{}') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(claim_next.shop_id, claim_next.fence, claim_next.secret, claim_next.runner);
  j private.jobs;
  k private.checks;
  v_way text[];
begin
  if private.is_over(s) or exists (select from private.machines m where m.shop_id = s.id and m.fence = s.fence and m.state <> 'ready') then
    return null;
  end if;

  select * into j from private.jobs t where t.shop_id = s.id and t.state in ('typing', 'checking');
  if found then
    if j.fence = s.fence and exists (select from private.attempts a where a.shop_id = s.id and a.job_id = j.id and a.fence = j.fence and a.attempt = j.attempt
                                       and a.runner = claim_next.runner and a.outcome is null) then
      -- The runner that has this try asks again, so it never got the answer and typed nothing. A second try would type the entry twice.
      return private.try_view(s, j);
    end if;
    -- Taking over is not a loss. If the old try was one, that has been written already.
    perform private.end_attempt(j, 'taken_over');
    select * into k from private.checks t
     where t.shop_id = s.id and t.job_id = j.id and t.fence = j.fence and t.attempt = j.attempt and t.parent_rev = s.head_rev
       and t.request_hash = encode(j.body_hash, 'hex') and t.map_version is not distinct from j.map_version;
    if j.attempt >= (select t.tries_in_all from private.settings t) then
      -- A runner that falls over again and again on one entry must not do it for ever.
      perform private.set_state(s.id, j.id, 'set_aside', 'tried_too_often');
    elsif private.has_moved(s, j) then
      perform private.set_state(s.id, j.id, 'conflict', 'place_moved');
    elsif k.shop_id is not null then
      return private.begin_try(s, j, 'checking') || jsonb_build_object('takeOver', private.check_view(k));
    elsif j.kind = 'desk' then
      -- Nobody can type again what a person typed. The line goes on without it.
      perform private.set_state(s.id, j.id, 'unsure', 'typing_lost');
    else
      return private.begin_try(s, j, 'typing');
    end if;
  end if;

  if s.paused_reason is not null then
    return null;
  end if;
  for j in select * from private.jobs t where t.shop_id = s.id and t.state = 'waiting' order by t.seq loop
    v_way := private.in_the_way(s, j, coalesce(here, '{}'));
    if v_way is null then
      return private.begin_try(s, j, 'typing');
    end if;
    perform private.set_state(s.id, j.id, v_way[1], v_way[2]);
  end loop;
  return null;
end $$;

drop function public.start_checking(uuid, integer, text, uuid, integer);
-- After the save key of the old program, and before the files are read. For desk work: after the files are frozen, which gives the
-- keyboard back. When the lease was over by then, the job ends here as `unsure`, so look at the state in the answer.
create function public.start_checking(shop_id uuid, fence integer, secret text, runner integer, job_id uuid, attempt integer, steps jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(start_checking.shop_id, start_checking.fence, start_checking.secret, start_checking.runner);
  j private.jobs := private.held(s, start_checking.job_id, start_checking.attempt);
begin
  if j.id is null then
    perform private.refuse(409, 'not_held', 'this try does not hold the line');
  end if;
  if j.kind = 'desk' and j.state = 'typing' then
    if not private.lease_lives(s, j) then
      perform private.end_attempt(j, 'unsure');
      return private.job_now(private.set_state(s.id, j.id, 'unsure', 'lease_over'));
    end if;
    update private.keyboards b set given_back_at = clock_timestamp() where b.shop_id = s.id;
  end if;
  if j.state = 'typing' then
    -- A list that is too long is left out. That is no reason to lose the entry.
    update private.attempts a set steps = start_checking.steps
     where a.shop_id = s.id and a.job_id = j.id and a.fence = j.fence and a.attempt = j.attempt and jsonb_typeof(start_checking.steps) = 'array' and octet_length(start_checking.steps::text) <= 65536;
    j := private.set_state(s.id, j.id, 'checking');
  end if;
  return private.job_now(j);
end $$;

drop function public.renew_keyboard(uuid, integer, text, uuid, integer, integer);
-- While the person is there. A lease that is over cannot come back.
create function public.renew_keyboard(shop_id uuid, fence integer, secret text, runner integer, job_id uuid, attempt integer, lease integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(renew_keyboard.shop_id, renew_keyboard.fence, renew_keyboard.secret, renew_keyboard.runner);
  j private.jobs := private.held(s, renew_keyboard.job_id, renew_keyboard.attempt);
  v_until timestamptz;
begin
  if j.id is null or not private.lease_lives(s, j) then
    perform private.refuse(409, 'lease_over', 'the time at the keyboard is over');
  end if;
  update private.keyboards b set until = clock_timestamp() + (select t.lease_time from private.settings t)
   where b.shop_id = s.id and b.lease = renew_keyboard.lease returning b.until into v_until;
  if not found then
    perform private.refuse(409, 'lease_over', 'the time at the keyboard is over');
  end if;
  return jsonb_build_object('lease', renew_keyboard.lease, 'until', private.utc(v_until));
end $$;

drop function public.give_up(uuid, integer, text, uuid, integer, text, text);
-- The entry ends without a record. It can never end as `saved` here.
create function public.give_up(shop_id uuid, fence integer, secret text, runner integer, job_id uuid, attempt integer, state text, reason text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(give_up.shop_id, give_up.fence, give_up.secret, give_up.runner);
  j private.jobs := private.held(s, give_up.job_id, give_up.attempt);
begin
  if give_up.state is null or give_up.state not in ('refused', 'conflict', 'unsure') then
    perform private.refuse(422, 'not_an_end', 'a machine can only end a job as refused, conflict or unsure');
  end if;
  if j.id is null then
    return private.not_held(s, give_up.job_id, give_up.attempt);
  end if;
  perform private.end_attempt(j, give_up.state);
  j := private.set_state(s.id, j.id, give_up.state, left(give_up.reason, 200));
  return private.job_now(j) || jsonb_build_object('rev', s.head_rev);
end $$;

drop function public.report_failure(uuid, integer, text, uuid, integer, text, text);
-- `job`: the old program died or hung on this entry while our runner was fine. `machine`: something of ours broke.
-- Only this function decides if there is another try. Asked twice, it counts once.
create function public.report_failure(shop_id uuid, fence integer, secret text, runner integer, job_id uuid, attempt integer, cause text, reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(report_failure.shop_id, report_failure.fence, report_failure.secret, report_failure.runner);
  j private.jobs := private.held(s, report_failure.job_id, report_failure.attempt);
begin
  if report_failure.cause is null or report_failure.cause not in ('job', 'machine') then
    perform private.refuse(422, 'no_cause', 'the cause is job or machine');
  end if;
  if j.id is null then
    return private.not_held(s, report_failure.job_id, report_failure.attempt);
  end if;
  if j.kind = 'desk' then
    -- A person typed, and nobody can type that again.
    perform private.end_attempt(j, 'unsure');
    return private.job_now(private.set_state(s.id, j.id, 'unsure', 'typing_lost')) || jsonb_build_object('rev', s.head_rev);
  end if;
  if report_failure.cause = 'machine' then
    if private.end_attempt(j, 'machine_failed') then
      j := private.count_loss(j);
    end if;
  elsif private.end_attempt(j, 'job_failed') then
    update private.jobs t set job_failures = t.job_failures + 1, interruptions = 0 where t.shop_id = s.id and t.id = j.id returning * into j;
    if j.job_failures >= 2 then
      j := private.set_state(s.id, j.id, 'set_aside', 'program_stopped_twice');
    end if;
  end if;
  if j.state <> 'set_aside' then
    j := private.set_state(s.id, j.id, 'waiting', left(report_failure.reason, 200));
  end if;
  return private.job_now(j) || jsonb_build_object('rev', s.head_rev);
end $$;

drop function public.shop_picture(uuid, integer, text, text);
-- What a page gets first, for one role. Every job that is open, and the last ones that ended.
create function public.shop_picture(shop_id uuid, fence integer, secret text, runner integer, for_role text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(shop_picture.shop_id, shop_picture.fence, shop_picture.secret, shop_picture.runner);
begin
  if for_role is null or for_role not in ('owner', 'staff', 'guest') then
    perform private.refuse(422, 'no_role', 'for which role');
  end if;
  return jsonb_build_object('headRev', s.head_rev, 'eventNo', s.last_event, 'paused', s.paused_reason is not null,
    'jobs', (select coalesce(jsonb_agg(private.job_view(x.j, for_role) order by (x.j).seq), '[]') from (
      (select j from private.jobs j where j.shop_id = s.id and j.state in ('waiting', 'typing', 'checking'))
      union all
      (select j from private.jobs j where j.shop_id = s.id and j.state not in ('waiting', 'typing', 'checking') order by j.seq desc limit 50)) x));
end $$;

drop function public.next_preview(uuid, integer, text);
-- For the machine: the next side copy to make, or null.
create function public.next_preview(shop_id uuid, fence integer, secret text, runner integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(next_preview.shop_id, next_preview.fence, next_preview.secret, next_preview.runner);
begin
  -- One for a book that has moved since is of no use to anybody.
  return (select jsonb_build_object('previewId', p.id, 'targetJobId', p.target_job_id, 'formId', o.form_id, 'mapVersion', o.map_version, 'key', o.receipt -> 'fileRowKey', 'parentRev', p.expected_head)
            from private.previews p join private.jobs o on o.shop_id = p.shop_id and o.id = p.target_job_id
           where p.shop_id = s.id and p.state = 'asked' and p.expected_head = s.head_rev and p.ends_at > clock_timestamp() order by p.ends_at limit 1);
end $$;

drop function public.preview_made(uuid, integer, text, uuid, jsonb);
-- `made`: {sha, object, objectVersion, diff}. Or {reason} when it cannot be done, which names the step.
create function public.preview_made(shop_id uuid, fence integer, secret text, runner integer, preview_id uuid, made jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(preview_made.shop_id, preview_made.fence, preview_made.secret, preview_made.runner);
begin
  if not coalesce(case when made ? 'sha' then made ->> 'sha' ~ '^[0-9a-f]{64}$' and private.has_parts(made, '{"object": "string", "diff": "object"}') and private.has_parts(made -> 'diff', '{"deleted": "array"}')
                       else private.has_parts(made, '{"reason": "string"}') end, false) then
    perform private.refuse(422, 'bad_preview', 'a part of this preview is missing or wrong');
  end if;
  update private.previews p set state = case when made ? 'sha' then 'ready' else 'refused' end, sha = made ->> 'sha', object = made ->> 'object',
         object_version = made ->> 'objectVersion', diff = made -> 'diff', reason = left(made ->> 'reason', 200)
   where p.shop_id = s.id and p.id = preview_made.preview_id and p.state = 'asked';
  return jsonb_build_object('taken', found);
end $$;

-- ---------- the end of a shop ----------

-- True when the shop is over. Its open jobs end here, and nothing of them is published. The caller holds the shop.
-- For a job that waited nothing was typed. For one that had begun nobody can say that.
create or replace function private.is_over(s private.shops) returns boolean
language plpgsql volatile set search_path = '' as $$
declare
  j private.jobs;
begin
  if s.ends_at is null or s.ends_at > clock_timestamp() then
    return false;
  end if;
  for j in select * from private.jobs t where t.shop_id = s.id and t.state in ('waiting', 'typing', 'checking') order by t.seq loop
    perform private.end_attempt(j, 'shop_over');
    perform private.set_state(s.id, j.id, case when j.state = 'waiting' then 'dropped' else 'unsure' end, 'shop_over');
  end loop;
  return true;
end $$;

-- ---------- which map, and which program ----------

-- The one way into the line. The caller has locked the shop and looked for the number already.
create or replace function private.put_in_line(shop private.shops, who private.caller, request jsonb, body_hash bytea) returns private.jobs
language plpgsql volatile set search_path = '' as $$
declare
  j private.jobs;
  v_seq integer;
  v_device uuid := (request ->> 'deviceId')::uuid;
  v_way text[];
  v_form text := request ->> 'formId';
  v_map integer := (request ->> 'formVersion')::integer;
begin
  if (select count(*) from private.jobs t where t.shop_id = shop.id and t.state = 'waiting') >= (select t.waiting_jobs from private.settings t) then
    perform private.refuse(429, 'line_is_full', 'the line is full, try again later');
  end if;
  -- The checker needs a map for every job. An undo takes the one that the entry was typed with.
  if request ->> 'kind' = 'undo' then
    select t.map_form, t.map_version into strict v_form, v_map from private.jobs t where t.shop_id = shop.id and t.id = (put_in_line.request ->> 'targetJobId')::uuid;
  elsif v_form is null then
    select p.checker_form, p.checker_map_version into strict v_form, v_map from private.programs p where p.id = shop.program_id;
  end if;
  insert into private.devices (shop_id, id) values (shop.id, v_device) on conflict on constraint devices_pkey do nothing;
  update private.shops t set last_seq = t.last_seq + 1 where t.id = shop.id returning t.last_seq into v_seq;
  insert into private.jobs (shop_id, id, seq, kind, form_id, program_version, map_form, map_version, request, body_hash, state, device_id, device_name, made_by, made_by_session)
  select shop.id, (request ->> 'id')::uuid, v_seq, request ->> 'kind', request ->> 'formId', (select p.version from private.programs p where p.id = shop.program_id), v_form, v_map, request, put_in_line.body_hash,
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

-- ---------- the checker ----------

drop function public.check_job(uuid, integer, text, uuid, integer, text);
-- Everything the checker needs, from here and not from the machine.
-- The checker passes on the secret that it got, so nobody else can make it look at a job or write a verdict about one.
create function public.check_job(shop_id uuid, fence integer, secret text, runner integer, job_id uuid, attempt integer, caller_key text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops;
  j private.jobs;
  c private.copies;
begin
  perform private.only_caller('checker', caller_key);
  s := private.as_machine(check_job.shop_id, check_job.fence, check_job.secret, check_job.runner);
  j := private.held(s, check_job.job_id, check_job.attempt);
  if j.id is null or j.state <> 'checking' then
    perform private.refuse(409, 'not_held', 'this try is not being checked');
  end if;
  c := private.head_of(s);
  return jsonb_build_object('request', j.request, 'requestHash', encode(j.body_hash, 'hex'), 'mapVersion', j.map_version,
    'manifest', (select p.manifest from private.programs p where p.id = s.program_id),
    'map', (select m.map from private.form_maps m where m.program_id = s.program_id and m.form_id = j.map_form and m.version = j.map_version),
    'fields', (select f.form -> 'fields' from private.forms f where f.program_id = s.program_id and f.form_id = j.map_form and f.version = j.map_version),
    'parentRev', c.rev, 'parentSha', c.sha, 'parentObject', c.object, 'parentObjectVersion', c.object_version,
    'rowVersion', (select r.row_version from private.records r where r.shop_id = s.id and r.form_id = j.form_id and r.key = j.request #>> '{editsRow,key}'),
    'target', (select jsonb_build_object('rev', t.rev, 'sha', t.sha, 'object', t.object, 'objectVersion', t.object_version) from private.copies t
                where j.kind = 'restore' and t.shop_id = s.id and t.rev::text = j.request ->> 'targetRev'));
end $$;

-- What the contract promises about a verdict. A part that is missing would read as "nothing is wrong" further down, so it stops here.
create or replace function private.is_whole(kind text, v jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  p jsonb := v -> 'proof';
  part text;
  r jsonb;
begin
  if v -> 'ok' = 'false' then
    return private.has_parts(v, '{"reasons": "array"}');
  end if;
  if v -> 'ok' is distinct from 'true' or not private.has_parts(v, '{"parentSha": "string", "sha": "string", "object": "string", "requestHash": "string", "diff": "object", "rowChanges": "object", "records": "object", "proof": "object"}')
     or not private.is_count(v -> 'parentRev') or not (coalesce(v -> 'mapVersion', 'null') = 'null' or private.is_count(v -> 'mapVersion', 1))
     or not private.has_parts(v -> 'rowChanges', '{"added": "array", "changed": "array", "deleted": "array"}')
     or not private.has_parts(v -> 'records', '{"added": "array", "changed": "array", "deleted": "array"}')
     or coalesce(jsonb_typeof(v -> 'otherRows'), 'object') <> 'object' or coalesce(jsonb_typeof(v -> 'grew'), 'object') <> 'object'
     or not private.has_parts(p, '{"jobId": "string", "place": "string", "kind": "string", "sha": "string", "otherFilesChanged": "array"}')
     or not private.is_count(p -> 'parentRev') or not private.is_count(p -> 'ms') then
    return false;
  end if;
  for r in select x from jsonb_array_elements((v #> '{records,added}') || (v #> '{records,changed}') || (v #> '{records,deleted}')) x loop
    if not private.has_parts(r, '{"key": "string", "values": "object", "other": "array"}') or not (private.has_parts(r, '{"formId": "string"}') or private.has_parts(r, '{"file": "string"}'))
       or not private.only_text(r -> 'values') then
      return false;
    end if;
  end loop;
  if kind in ('add', 'edit') then
    if not private.has_parts(p, '{"file": "string", "changedRowKey": "string", "fileRowKey": "string", "screenRowKey": "string", "asked": "object", "screenReadback": "object", "found": "object",
                                  "askedBytes": "object", "foundBytes": "object", "notSeenOnScreen": "array", "reopenedSame": "boolean"}')
       or not private.is_count(p -> 'rowsBefore') or not private.is_count(p -> 'rowsAfter') then
      return false;
    end if;
    foreach part in array array['asked', 'screenReadback', 'found', 'askedBytes', 'foundBytes'] loop
      if not private.only_text(p -> part) then
        return false;
      end if;
    end loop;
  end if;
  return private.has_parts(p, case kind when 'desk' then '{"changedRowKeys": "array"}' when 'undo' then '{"goneRowKey": "string", "laterJobsSame": "boolean"}'
                                        when 'restore' then '{"sameAsRev": "number"}' else '{}' end::jsonb);
end $$;

drop function public.write_check(uuid, integer, uuid, integer, jsonb, text);
-- One verdict for each try, and it stays. A bad one goes to another table, where `publish` never looks.
-- `rowChanges` are the raw rows, `records` the same rows by the boxes of the form.
create function public.write_check(shop_id uuid, fence integer, job_id uuid, attempt integer, verdict jsonb, caller_key text, machine_days jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops;
  j private.jobs;
  v_ok boolean := coalesce(verdict -> 'ok' = 'true', false);
  v_sha text;
  v_was_ok boolean;
begin
  perform private.only_caller('checker', caller_key);
  select * into s from private.shops t where t.id = write_check.shop_id for update;
  if s.fence is distinct from write_check.fence then
    perform private.refuse(403, 'old_fence', 'another machine has this shop now');
  end if;
  j := private.held(s, write_check.job_id, write_check.attempt);
  if j.id is null or j.state <> 'checking' then
    perform private.refuse(409, 'not_held', 'this try is not being checked');
  end if;
  if not private.is_whole(j.kind, verdict) then
    perform private.refuse(422, 'bad_verdict', 'a part of this verdict is missing or wrong');
  end if;
  -- The two days of the old computer. They come from the machine, and nobody can find them out later.
  if machine_days is not null and not coalesce(case when jsonb_typeof(machine_days) = 'object' then machine_days - array['start', 'end'] = '{}'
                                                 and machine_days ->> 'start' ~ '^[0-9]{8}$' and machine_days ->> 'end' ~ '^[0-9]{8}$' end, false) then
    perform private.refuse(422, 'bad_days', 'the days of the old computer are wrong');
  end if;
  select x.sha, x.ok into v_sha, v_was_ok from (
    select k.sha, true from private.checks k where k.shop_id = s.id and k.job_id = j.id and k.fence = j.fence and k.attempt = j.attempt
    union all
    select f.sha, false from private.check_failures f where f.shop_id = s.id and f.job_id = j.id and f.fence = j.fence and f.attempt = j.attempt) x(sha, ok);
  if found then
    if v_sha is distinct from verdict ->> 'sha' or v_was_ok <> v_ok then
      perform private.refuse(409, 'checked_already', 'this try has another verdict already');
    end if;
    return jsonb_build_object('ok', v_was_ok);
  end if;
  update private.attempts a set machine_days = write_check.machine_days where a.shop_id = s.id and a.job_id = j.id and a.fence = j.fence and a.attempt = j.attempt;
  if v_ok then
    if verdict ->> 'parentRev' is distinct from s.head_rev::text then
      perform private.refuse(409, 'wrong_parent', 'the book has moved');
    end if;
    insert into private.checks (shop_id, job_id, fence, attempt, parent_rev, parent_sha, sha, object, object_version, map_version, request_hash, diff, row_changes, records, other_rows, grew, notes, proof, evidence)
    values (s.id, j.id, j.fence, j.attempt, s.head_rev, verdict ->> 'parentSha', verdict ->> 'sha', verdict ->> 'object', verdict ->> 'objectVersion',
            (verdict ->> 'mapVersion')::integer, verdict ->> 'requestHash', verdict -> 'diff', verdict -> 'rowChanges', verdict -> 'records', verdict -> 'otherRows', verdict -> 'grew',
            private.only_keys(verdict, array['repaired', 'changedNotRead', 'deletedPlaces', 'notInIndex']), verdict -> 'proof', verdict -> 'evidence');
  else
    insert into private.check_failures (shop_id, job_id, fence, attempt, sha, object, reasons)
    values (s.id, j.id, j.fence, j.attempt, verdict ->> 'sha', verdict ->> 'object', verdict -> 'reasons');
  end if;
  return jsonb_build_object('ok', v_ok);
end $$;

-- The rules of `receiptProblems` in the contract, and the request that we stored. Null when all is well.
create or replace function private.typed_problem(s private.shops, j private.jobs, k private.checks) returns text
language plpgsql stable set search_path = '' as $$
declare
  p jsonb := k.proof;
  v_asked jsonb := k.proof -> 'asked';
  v_wanted jsonb := j.request -> 'values';
  v_add boolean := j.kind = 'add';
  v_added jsonb := private.form_rows(k.records -> 'added');
  v_changed jsonb := private.form_rows(k.records -> 'changed');
  v_row jsonb := case when j.kind = 'add' then v_added else v_changed end -> 0;
  v_old jsonb;
  v_map jsonb;
  part text;
begin
  if jsonb_array_length(v_added) <> v_add::integer or jsonb_array_length(v_changed) <> (not v_add)::integer or k.records -> 'deleted' <> '[]'
     or v_row ->> 'formId' is distinct from j.form_id or private.strange_table(s.program_id, j.form_id, j.map_version, k.records) then
    return 'rows';
  end if;
  if (v_row ->> 'key') is null or array[p ->> 'changedRowKey', p ->> 'fileRowKey', p ->> 'screenRowKey'] is distinct from array_fill(v_row ->> 'key', array[3]) then
    return 'row_keys';
  end if;
  if (p ->> 'rowsAfter')::integer is distinct from (p ->> 'rowsBefore')::integer + v_add::integer
     or p -> 'reopenedSame' is distinct from 'true' or p -> (case when v_add then 'oldRowsSame' else 'otherRowsSame' end) is distinct from 'true' then
    return 'row_count';
  end if;

  -- Each value that was sent, and nothing more. Only the number of a new record may be added, because the machine picks it.
  if v_asked is null or not v_asked @> v_wanted or exists (
       select from jsonb_object_keys(v_asked - array(select jsonb_object_keys(v_wanted))) x(key)
        where not v_add or x.key not in (select f.key from private.fields_of(s.program_id, j.form_id, j.map_version) f where f.is_key)) then
    return 'asked';
  end if;
  foreach part in array array['screenReadback', 'found', 'askedBytes', 'foundBytes'] loop
    if array(select jsonb_object_keys(p -> part) order by 1) is distinct from array(select jsonb_object_keys(v_asked) order by 1) then
      return part;
    end if;
  end loop;
  if exists (select from jsonb_array_elements_text(p -> 'notSeenOnScreen') x(key) where not v_asked ? x.key) then
    return 'notSeenOnScreen';
  end if;
  if exists (select from jsonb_each_text(v_asked) a
              where p -> 'found' ->> a.key is distinct from a.value
                 or v_row -> 'values' ->> a.key is distinct from a.value
                 or p -> 'foundBytes' ->> a.key is distinct from p -> 'askedBytes' ->> a.key
                 or (a.value <> '' and p -> 'askedBytes' ->> a.key = '')
                 or (p -> 'screenReadback' ->> a.key is distinct from a.value and not coalesce(p -> 'notSeenOnScreen' ? a.key, false))) then
    return 'value';
  end if;

  -- A column that no box stands for may change only when the map says so.
  select m.map into v_map from private.form_maps m where m.program_id = s.program_id and m.form_id = j.form_id and m.version = j.map_version;
  if exists (select from jsonb_array_elements_text(coalesce(v_row -> 'other', '[]')) o(col)
              where not exists (select from jsonb_array_elements(v_map -> 'sideChanges') c where c ->> 'file' = v_map ->> 'file' and c ->> 'column' = o.col)) then
    return 'unlisted_column';
  end if;

  select r."values" || coalesce(h."values", '{}') into v_old
    from private.records r left join private.record_private h using (shop_id, form_id, key)
   where r.shop_id = s.id and r.form_id = j.form_id and r.key = v_row ->> 'key';
  if v_add then
    return case when found then 'old_row'                   -- it looks like the new one, but it was there before
                -- A box that nobody sent stays empty, but for the number and for what the map says the program fills in itself.
                when exists (select from private.fields_of(s.program_id, j.form_id, j.map_version) f
                              where not f.is_key and not v_asked ? f.key and coalesce(v_row -> 'values' ->> f.key, '') <> ''
                                and not exists (select from jsonb_array_elements(v_map -> 'sideChanges') c where c ->> 'file' = v_map ->> 'file' and c ->> 'column' = f.col)) then 'unasked_change' end;
  end if;
  if not found or v_row ->> 'key' is distinct from j.request #>> '{editsRow,key}' then
    return 'other_record';
  end if;
  if exists (select from jsonb_object_keys(v_old || (v_row -> 'values')) x(key)
              where not v_wanted ? x.key and v_old -> x.key is distinct from v_row -> 'values' -> x.key) then
    return 'unasked_change';
  end if;
  return null;
end $$;

-- The records after this change. The rows come from the checker, never from the machine.
create or replace function private.apply_rows(s private.shops, k private.checks, new_rev integer) returns void
language plpgsql volatile set search_path = '' as $$
declare
  r jsonb;
begin
  delete from private.records t using jsonb_array_elements(k.records -> 'deleted') x
   where t.shop_id = s.id and t.form_id = x ->> 'formId' and t.key = x ->> 'key';
  for r in select x from jsonb_array_elements((k.records -> 'added') || (k.records -> 'changed')) x where x ->> 'formId' is not null loop
    perform private.put_record(s, r ->> 'formId', r ->> 'key', r -> 'values', new_rev);
  end loop;
end $$;

-- Why this add cannot be taken back any more. Null when it can.
create or replace function private.why_no_undo(s private.shops, o private.jobs) returns text
language plpgsql stable set search_path = '' as $$
begin
  if o.id is null or o.kind <> 'add' then
    return 'only_an_add';
  elsif o.state <> 'saved' then
    return 'not_saved';
  elsif exists (
    select from private.jobs x
      join private.attempts a on a.shop_id = x.shop_id and a.job_id = x.id and a.outcome = 'published'
      join private.checks k on k.shop_id = a.shop_id and k.job_id = a.job_id and k.fence = a.fence and k.attempt = a.attempt
      cross join lateral jsonb_array_elements((k.records -> 'added') || (k.records -> 'changed') || (k.records -> 'deleted')) r
     where x.shop_id = s.id and x.state = 'saved' and x.kind in ('edit', 'desk', 'import') and (x.receipt ->> 'rev')::integer > (o.receipt ->> 'rev')::integer
       and r ->> 'formId' = o.form_id and r ->> 'key' = o.receipt ->> 'fileRowKey') then
    return 'changed_later';
  end if;
  return null;
end $$;

create or replace function private.undo_problem(s private.shops, j private.jobs, k private.checks) returns text
language plpgsql stable set search_path = '' as $$
declare
  o private.jobs;
  v_gone jsonb := k.records -> 'deleted';
begin
  select * into o from private.jobs t where t.shop_id = s.id and t.id = (j.request ->> 'targetJobId')::uuid;
  if private.why_no_undo(s, o) is not null then
    return private.why_no_undo(s, o);
  elsif not exists (select from private.previews p where p.shop_id = s.id and p.id = (j.request ->> 'previewId')::uuid and p.target_job_id = o.id and p.sha = k.sha) then
    return 'other_preview';                                 -- only the very files that the person said yes to
  elsif private.form_rows(k.records -> 'added') <> '[]' or private.form_rows(k.records -> 'changed') <> '[]' or jsonb_array_length(v_gone) <> 1
     or private.strange_table(s.program_id, o.form_id, o.map_version, k.records)
     or v_gone #>> '{0,formId}' is distinct from o.form_id or v_gone #>> '{0,key}' is distinct from o.receipt ->> 'fileRowKey'
     or k.proof ->> 'goneRowKey' is distinct from o.receipt ->> 'fileRowKey' or k.proof -> 'laterJobsSame' is distinct from 'true' then
    return 'rows';
  end if;
  return null;
end $$;

-- Any row may have changed. It counts only when the person had the keyboard of this machine and gave it back in time.
create or replace function private.desk_problem(s private.shops, j private.jobs, k private.checks) returns text
language sql stable set search_path = '' as $$
  select case
    when not exists (select from private.keyboards b where b.shop_id = s.id and b.job_id = j.id and b.given_back_at is not null and b.given_back_at <= b.until
                        and b.holder_session = j.request ->> 'sessionId') then 'no_keyboard'
    when array(select x from jsonb_array_elements_text(k.proof -> 'changedRowKeys') x order by 1) is distinct from
         array(select r ->> 'key' from jsonb_array_elements((k.records -> 'added') || (k.records -> 'changed') || (k.records -> 'deleted')) r order by 1) then 'rows' end
$$;

drop function public.publish(uuid, integer, text, uuid, integer, integer, text, jsonb);
-- In one step: the head, the records, the receipt, the state and the events. Or nothing at all.
-- Asked twice, it gives back the job as it is now.
create function public.publish(shop_id uuid, fence integer, secret text, runner integer, job_id uuid, attempt integer, parent_rev integer, sha text, receipt_draft jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(publish.shop_id, publish.fence, publish.secret, publish.runner);
  j private.jobs := private.held(s, publish.job_id, publish.attempt);
  h private.copies := private.head_of(s);
  k private.checks;
  v_problem text;
begin
  if j.id is null or private.is_over(s) then
    return private.not_held(s, publish.job_id, publish.attempt);
  end if;
  if j.state <> 'checking' then
    perform private.refuse(409, 'not_checking', 'start_checking comes first');
  end if;
  if private.has_moved(s, j) then
    perform private.refuse(409, 'place_moved', 'this shop works in another place now');
  end if;
  if publish.parent_rev is distinct from s.head_rev then
    perform private.refuse(409, 'wrong_parent', 'the book has moved');
  end if;
  select * into k from private.checks t
   where t.shop_id = s.id and t.job_id = j.id and t.fence = j.fence and t.attempt = j.attempt
     and t.parent_rev = h.rev and t.parent_sha = h.sha and t.sha = publish.sha
     and t.map_version is not distinct from j.map_version and t.request_hash = encode(j.body_hash, 'hex');
  if not found then
    perform private.refuse(409, 'no_check', 'nobody has checked these files for this try');
  end if;
  if receipt_draft is distinct from k.proof then
    perform private.refuse(409, 'other_receipt', 'the checker saw something else');
  end if;
  if j.kind = 'edit' and not private.still_the_same(s.id, j.form_id, j.request -> 'editsRow') then
    v_problem := 'record_moved';
  else
    v_problem := private.proof_problem(s, j, k);
  end if;
  if v_problem is not null then
    perform private.refuse(409, 'bad_proof_' || v_problem, 'this check does not prove this entry');
  end if;

  update private.shops t set head_rev = t.head_rev + 1 where t.id = s.id returning * into s;
  insert into private.copies (shop_id, rev, sha, object, object_version, parent_rev, kind, job_id, made_by)
  values (s.id, s.head_rev, k.sha, k.object, k.object_version, h.rev, j.kind, j.id, j.made_by);
  perform private.apply_kind(s, j, k, s.head_rev);
  update private.jobs t set receipt = k.proof || jsonb_build_object('shopId', s.id, 'rev', s.head_rev) where t.shop_id = s.id and t.id = j.id;
  perform private.end_attempt(j, 'published');
  j := private.set_state(s.id, j.id, 'saved');
  perform private.keep_copy(s.id, s.head_rev);
  return private.job_now(j) || jsonb_build_object('rev', s.head_rev);
end $$;

grant execute on function public.machine_ready(uuid, integer, text, integer, uuid, integer, text, integer),
  public.read_head(uuid, integer, text, integer, uuid),
  public.claim_next(uuid, integer, text, integer, text[]),
  public.start_checking(uuid, integer, text, integer, uuid, integer, jsonb),
  public.renew_keyboard(uuid, integer, text, integer, uuid, integer, integer),
  public.give_up(uuid, integer, text, integer, uuid, integer, text, text),
  public.report_failure(uuid, integer, text, integer, uuid, integer, text, text),
  public.shop_picture(uuid, integer, text, integer, text),
  public.next_preview(uuid, integer, text, integer),
  public.preview_made(uuid, integer, text, integer, uuid, jsonb),
  public.publish(uuid, integer, text, integer, uuid, integer, integer, text, jsonb) to anon;

grant execute on function public.check_job(uuid, integer, text, integer, uuid, integer, text),
  public.write_check(uuid, integer, uuid, integer, jsonb, text, jsonb) to service_role;

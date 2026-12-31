-- What a machine asks for. It has only the public key, so its fence and its one-shop secret say who it is.

-- The one place that decides if a machine is heard. It gives back the shop, held until the end of the call.
-- A wrong secret, an old fence, a stopped machine and no such shop get the same words.
create function private.as_machine(shop uuid, fence integer, secret text, in_states text[] default '{ready,stopping}') returns private.shops
language plpgsql volatile set search_path = '' as $$
declare
  s private.shops;
  v_hash bytea := private.secret_hash(secret);
begin
  perform private.only_post();
  -- First without the lock, so that a stranger cannot make a shop wait.
  if exists (select from private.machines m where m.shop_id = shop and m.fence = as_machine.fence and m.secret_hash = v_hash) then
    select * into s from private.shops t where t.id = shop for update;
    if exists (select from private.machines m where m.shop_id = s.id and m.fence = s.fence and m.fence = as_machine.fence and m.state = any (in_states)) then
      return s;
    end if;
  end if;
  perform private.refuse(403, 'old_fence', 'another machine has this shop now');
end $$;

create function private.head_of(s private.shops) returns private.copies
language sql stable set search_path = '' as $$
  select c from private.copies c where c.shop_id = s.id and c.rev = s.head_rev
$$;

-- It has loaded a book. Only the present one counts.
create function public.machine_ready(shop_id uuid, fence integer, secret text, reservation_id uuid, loaded_rev integer, loaded_sha text, manifest_version integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(machine_ready.shop_id, machine_ready.fence, machine_ready.secret, '{reserved,starting,ready}');
  c private.copies := private.head_of(s);
begin
  if loaded_rev is distinct from c.rev or loaded_sha is distinct from c.sha
     or not exists (select from private.programs p where p.id = s.program_id and p.version = machine_ready.manifest_version) then
    perform private.refuse(409, 'wrong_book', 'this is not the present book or program');
  end if;
  update private.machines m set state = 'ready', ready_at = coalesce(m.ready_at, clock_timestamp())
   where m.shop_id = s.id and m.fence = s.fence and m.reservation_id = machine_ready.reservation_id;
  if not found then
    perform private.refuse(403, 'old_fence', 'another machine has this shop now');
  end if;
  -- A job may have come in while it was starting, so it is told to look.
  return jsonb_build_object('state', 'ready', 'rev', c.rev, 'look', private.has_work(s.id));
end $$;

create function private.check_view(c private.checks) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('parentRev', c.parent_rev, 'sha', c.sha, 'object', c.object, 'objectVersion', c.object_version, 'mapVersion', c.map_version))
         || jsonb_build_object('proof', c.proof, 'evidence', c.evidence)
   where c.shop_id is not null
$$;

create function private.job_now(j private.jobs) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('jobId', j.id, 'kind', j.kind, 'state', j.state, 'stateVersion', j.state_version, 'reason', j.reason,
                                              'attempt', j.attempt)) || case when j.receipt is not null then jsonb_build_object('receipt', j.receipt) else '{}' end
$$;

-- Changes nothing. After a lost answer the machine asks this before it types anything.
create function public.read_head(shop_id uuid, fence integer, secret text, job_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(read_head.shop_id, read_head.fence, read_head.secret, '{reserved,starting,ready,stopping}');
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

-- True while the person of this desk job has the keyboard of this machine.
create function private.lease_lives(s private.shops, j private.jobs) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from private.keyboards b where b.shop_id = s.id and b.job_id = j.id and b.fence = s.fence and b.given_back_at is null and b.until > clock_timestamp())
$$;

-- A new try of this job, by this machine.
create function private.begin_try(s private.shops, j private.jobs, new_state text) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  c private.copies := private.head_of(s);
  v_more jsonb := '{}';
begin
  update private.jobs t set fence = s.fence, attempt = t.attempt + 1 where t.shop_id = s.id and t.id = j.id returning * into strict j;
  insert into private.attempts (shop_id, job_id, fence, attempt) values (s.id, j.id, j.fence, j.attempt);
  j := private.set_state(s.id, j.id, new_state);
  if j.kind = 'desk' and new_state = 'typing' then
    if not private.lease_lives(s, j) then
      update private.shops t set last_lease = t.last_lease + 1 where t.id = s.id returning * into s;
      insert into private.keyboards (shop_id, job_id, holder_session, lease, fence, until)
      select s.id, j.id, j.request ->> 'sessionId', s.last_lease, s.fence, clock_timestamp() + t.lease_time from private.settings t
      on conflict on constraint keyboards_pkey do update set job_id = excluded.job_id, holder_session = excluded.holder_session, lease = excluded.lease,
        fence = excluded.fence, until = excluded.until, given_back_at = null;
    end if;
    select jsonb_build_object('lease', b.lease, 'until', private.utc(b.until)) into strict v_more from private.keyboards b where b.shop_id = s.id;
  elsif j.kind = 'restore' then
    select jsonb_build_object('target', jsonb_build_object('rev', t.rev, 'sha', t.sha, 'object', t.object, 'objectVersion', t.object_version)) into strict v_more
      from private.copies t where t.shop_id = s.id and t.rev = (j.request ->> 'targetRev')::integer;
  elsif j.kind = 'undo' then
    select jsonb_build_object('preview', jsonb_build_object('sha', p.sha, 'object', p.object, 'objectVersion', p.object_version)) into strict v_more
      from private.previews p where p.shop_id = s.id and p.id = (j.request ->> 'previewId')::uuid;
  end if;
  return private.job_now(j) || v_more || jsonb_build_object(
    'request', j.request, 'mapVersion', j.map_version, 'timeZone', s.time_zone,
    'map', (select m.map from private.form_maps m where m.program_id = s.program_id and m.form_id = j.form_id and m.version = j.map_version),
    'parentRev', c.rev, 'parentSha', c.sha, 'parentObject', c.object, 'parentObjectVersion', c.object_version);
end $$;

-- One job, or null. A job that somebody left active comes first, also while the line is paused.
-- `here`: the sessions that are connected now. A desk job of somebody who has gone is dropped.
create function public.claim_next(shop_id uuid, fence integer, secret text, here text[] default '{}') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(claim_next.shop_id, claim_next.fence, claim_next.secret);
  j private.jobs;
  k private.checks;
  v_way text[];
begin
  if private.is_over(s) or exists (select from private.machines m where m.shop_id = s.id and m.fence = s.fence and m.state <> 'ready') then
    return null;
  end if;

  select * into j from private.jobs t where t.shop_id = s.id and t.state in ('typing', 'checking');
  if found then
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
    elsif j.kind = 'desk' and not private.lease_lives(s, j) then
      -- Nobody can type again what a person typed. The line goes on without it.
      perform private.set_state(s.id, j.id, 'unsure', 'lease_over');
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

-- The job when this very try holds the line. Otherwise null.
create function private.held(s private.shops, job uuid, attempt integer) returns private.jobs
language sql stable set search_path = '' as $$
  select j from private.jobs j where j.shop_id = s.id and j.id = job and j.fence = s.fence and j.attempt = held.attempt and j.state in ('typing', 'checking')
$$;

-- A try that is over: the job as it is now, if this machine had it. Anything else is a mistake of the runner.
create function private.not_held(s private.shops, job uuid, attempt integer) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  j private.jobs;
begin
  select t.* into j from private.jobs t join private.attempts a on a.shop_id = t.shop_id and a.job_id = t.id
   where t.shop_id = s.id and t.id = job and a.fence = s.fence and a.attempt = not_held.attempt and a.outcome is not null;
  if not found then
    perform private.refuse(409, 'not_held', 'this try does not hold the line');
  end if;
  return private.job_now(j) || jsonb_build_object('rev', s.head_rev);
end $$;

-- After the save key of the old program, and before the files are read. For desk work: after the files are frozen, which gives the
-- keyboard back. When the lease was over by then, the job ends here as `unsure`, so look at the state in the answer.
create function public.start_checking(shop_id uuid, fence integer, secret text, job_id uuid, attempt integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(start_checking.shop_id, start_checking.fence, start_checking.secret);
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
    j := private.set_state(s.id, j.id, 'checking');
  end if;
  return private.job_now(j);
end $$;

-- While the person is there. A lease that is over cannot come back.
create function public.renew_keyboard(shop_id uuid, fence integer, secret text, job_id uuid, attempt integer, lease integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(renew_keyboard.shop_id, renew_keyboard.fence, renew_keyboard.secret);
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

-- The entry ends without a record. It can never end as `saved` here.
create function public.give_up(shop_id uuid, fence integer, secret text, job_id uuid, attempt integer, state text, reason text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(give_up.shop_id, give_up.fence, give_up.secret);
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

-- `job`: the old program died or hung on this entry while our runner was fine. `machine`: something of ours broke.
-- Only this function decides if there is another try. Asked twice, it counts once.
create function public.report_failure(shop_id uuid, fence integer, secret text, job_id uuid, attempt integer, cause text, reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(report_failure.shop_id, report_failure.fence, report_failure.secret);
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

-- What a page gets first, for one role. Every job that is open, and the last ones that ended.
create function public.shop_picture(shop_id uuid, fence integer, secret text, for_role text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(shop_picture.shop_id, shop_picture.fence, shop_picture.secret);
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

grant execute on function public.machine_ready(uuid, integer, text, uuid, integer, text, integer), public.read_head(uuid, integer, text, uuid),
  public.claim_next(uuid, integer, text, text[]), public.start_checking(uuid, integer, text, uuid, integer), public.renew_keyboard(uuid, integer, text, uuid, integer, integer),
  public.give_up(uuid, integer, text, uuid, integer, text, text), public.report_failure(uuid, integer, text, uuid, integer, text, text),
  public.shop_picture(uuid, integer, text, text) to anon;

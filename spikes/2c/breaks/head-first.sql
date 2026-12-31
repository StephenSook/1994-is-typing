-- Broken on purpose: the head moves first and the job is marked in a second step. This is design B of the save model.
-- After a kill between the two, nothing tells the next machine that the head already holds the sale, so it types it again.
alter function publish rename to publish_good;
create function publish(p_shop uuid, p_fence int, p_secret text, p_job uuid, p_attempt int, p_parent_rev int, p_sha text, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform publish_good(p_shop, p_fence, p_secret, p_job, p_attempt, p_parent_rev, p_sha, p_draft);
  update jobs set state = 'checking' where shop_id = p_shop and id = p_job;
  update attempts set outcome = null where shop_id = p_shop and job_id = p_job and attempt = p_attempt;
  return job_view(p_shop, p_job);
end $$;
create function second_step(p_shop uuid, p_fence int, p_secret text, p_job uuid, p_attempt int, p_parent_rev int, p_sha text, p_draft jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  update jobs set state = 'saved' where shop_id = p_shop and id = p_job;
  update attempts set outcome = 'published' where shop_id = p_shop and job_id = p_job and attempt = p_attempt;
$$;
grant execute on function publish, second_step to machine;

-- Broken on purpose: the job is called saved first and the head moves in a second step.
-- After a kill between the two, the phone says Saved and the book does not hold the sale.
alter function publish rename to publish_good;
create function publish(p_shop uuid, p_fence int, p_secret text, p_job uuid, p_attempt int, p_parent_rev int, p_sha text, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update jobs set state = 'saved' where shop_id = p_shop and id = p_job;
  return job_view(p_shop, p_job);
end $$;
create function second_step(p_shop uuid, p_fence int, p_secret text, p_job uuid, p_attempt int, p_parent_rev int, p_sha text, p_draft jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update jobs set state = 'checking' where shop_id = p_shop and id = p_job;
  perform publish_good(p_shop, p_fence, p_secret, p_job, p_attempt, p_parent_rev, p_sha, p_draft);
end $$;
grant execute on function publish, second_step to machine;

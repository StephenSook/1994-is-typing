-- What does the platform hand to a database function, and what does it write to its logs?
-- These functions hold no data. The last migration of this test takes them away again.

create function public.probe_request() returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  heads jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
begin
  -- Names only. A value could be a key. Only the headers that can hold an address give their value.
  return jsonb_build_object(
    'method', current_setting('request.method', true),
    'path', current_setting('request.path', true),
    'role', current_user,
    'headers', (select coalesce(jsonb_agg(h.name order by h.name), '[]') from jsonb_object_keys(heads) as h(name)),
    'address', (select coalesce(jsonb_object_agg(h.key, h.value), '{}') from jsonb_each_text(heads) as h
                where h.key in ('x-forwarded-for', 'x-real-ip', 'forwarded', 'cloudfront-viewer-address', 'true-client-ip', 'cf-connecting-ip', 'x-client-ip')
                   or h.key like '%viewer%' or h.key like '%client-ip%' or h.key like '%source-ip%'),
    'log_min_duration_statement', current_setting('log_min_duration_statement', true),
    'log_parameter_max_length', current_setting('log_parameter_max_length', true),
    'log_parameter_max_length_on_error', current_setting('log_parameter_max_length_on_error', true),
    'log_statement', current_setting('log_statement', true),
    'statement_timeout', current_setting('statement_timeout', true)
  );
end $$;

-- Does a slow call, or a failing one, write its arguments to the database log? Called with a made-up word only.
create function public.probe_slow(guest_credential text) returns text
language plpgsql volatile set search_path = '' as $$
begin
  perform pg_catalog.pg_sleep(1.5);
  return 'slow, ' || length(guest_credential) || ' letters';
end $$;

create function public.probe_error(guest_credential text) returns text
language plpgsql volatile set search_path = '' as $$
begin
  raise exception 'probe error' using errcode = 'P0001';
end $$;

-- Which status does the Data API give for an error of our own?
create function public.probe_status(code text) returns text
language plpgsql volatile set search_path = '' as $$
begin
  raise exception 'probe status' using errcode = code, detail = 'a detail', hint = 'a hint';
end $$;

grant execute on function public.probe_request(), public.probe_slow(text), public.probe_error(text), public.probe_status(text) to anon, authenticated;

-- No grant on purpose. Can the public key call it all the same?
create function public.probe_no_grant() returns text
language sql stable set search_path = '' as $$ select 'reached' $$;

create schema auth;
create table auth."user" (id text primary key, email text);
-- On AWS this reads the signed token. Here a test says who is asking.
create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('test.uid', true), '') $$;
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('test.jwt', true), '')::jsonb $$;
grant usage on schema auth to public;
grant select (id), references on auth."user" to amplify_admin;
grant usage on schema public to anon, authenticated, service_role;
alter schema public owner to amplify_admin;

-- Stand-ins for what Amplify brings. Only what our migrations and tests touch.
create role amplify_admin login;            -- owns what a migration makes. Not a superuser, as on AWS
create role anon nologin;                   -- a caller with only the public key: guests and machines
create role authenticated nologin;          -- a person who signed in
create role service_role nologin bypassrls; -- a caller with an AWS signature: our Lambdas

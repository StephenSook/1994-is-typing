-- Nobody outside reaches a table. This looks at the catalogue, so a table that is made later is covered too.
set search_path = tap, public;

create function cases.visitor_cannot_write_tables() returns setof text language plpgsql as $$
begin
  return next is_empty($q$
    select r.role, c.oid::regclass, p.right
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      cross join (values ('anon'), ('authenticated'), ('service_role')) r(role)
      cross join (values ('select'), ('insert'), ('update'), ('delete'), ('truncate'), ('references'), ('trigger')) p("right")
     where n.nspname in ('private', 'public') and c.relkind in ('r', 'v', 'm', 'p', 'f') and has_table_privilege(r.role, c.oid, p."right")
  $q$, 'no role from outside has a right on a table');
  return next is_empty($q$
    select r.role from (values ('anon'), ('authenticated'), ('service_role')) r(role) where has_schema_privilege(r.role, 'private', 'usage')
  $q$, 'no role from outside may look into private');
  return next is_empty($q$
    select c.oid::regclass from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'private' and c.relkind = 'r' and not c.relrowsecurity
  $q$, 'row level security is on for each table');
  return next is_empty($q$ select tablename from pg_tables where schemaname = 'public' $q$, 'public holds no table');
end $$;

create function cases.seen_hash_is_the_one_of_the_checker() returns setof text language plpgsql as $$
begin
  -- Made with the rule of crates/check/src/lib.rs, outside this database.
  return next is(private.seen_hash('{"phone": "4045550100", "name": "MARIA EXAMPLE"}'),
    '1f29a8ff32be8c31940a0fe208f4f4d5fd601aa9d87a01f1b8ada2de28d26cbe', 'the same sum as in Rust');
  return next is(private.seen_hash('{}'), encode(sha256(''), 'hex'), 'nothing seen');
end $$;

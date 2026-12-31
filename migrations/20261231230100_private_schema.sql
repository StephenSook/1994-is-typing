-- Everything a shop owns lives in the schema `private`. The Data API serves only `public`, so no address leads to a table.
-- Visitors, machines and our Lambdas get functions, one by one. See docs/design/backend.md.
create schema private;
revoke all on schema private from public;

-- PostgreSQL lets everybody call a new function. Not here. This line is for each function that we ever make.
alter default privileges revoke execute on functions from public;

-- ---------- small tools ----------

-- PT404 becomes the HTTP status 404. `word` is for a program, `message` is for a person.
create function private.refuse(status integer, word text, message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'PT' || status, message = refuse.message, detail = refuse.word;
end $$;

-- The same rule as in the contract. An id that the machine could not read must not get into the line.
create function private.as_uuid(word text) returns uuid
language sql immutable set search_path = '' as $$
  select case when word ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then word::uuid end
$$;

-- UTC in ISO 8601 with a Z, as the contract wants it.
create function private.utc(at timestamptz) returns text
language sql immutable set search_path = '' as $$
  select to_char(at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

create function private.hash_of(word text) returns bytea
language sql immutable set search_path = '' as $$ select sha256(convert_to(word, 'UTF8')) $$;

-- The credential of a guest and the token of an invitation are 64 letters of hex. The shape comes first:
-- a very long text ends here and is never hashed.
create function private.secret_hash(word text) returns bytea
language sql immutable set search_path = '' as $$
  select case when octet_length(word) = 64 and word ~ '^[0-9a-f]{64}$' then private.hash_of(word) end
$$;

create function private.new_secret() returns text
language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
$$;

-- A length as 8 bytes, little end first.
create function private.length_bytes(n integer) returns bytea
language sql immutable set search_path = '' as $$
  select set_byte(set_byte(set_byte(set_byte('\x0000000000000000'::bytea, 0, n & 255), 1, (n >> 8) & 255), 2, (n >> 16) & 255), 3, (n >> 24) & 255)
$$;

-- The same sum as `seen_hash` in crates/check: each key and each value with its length in front, sorted by the bytes of the key.
create function private.seen_hash(vals jsonb) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(coalesce(string_agg(
           private.length_bytes(octet_length(convert_to(v.key, 'UTF8'))) || convert_to(v.key, 'UTF8')
           || private.length_bytes(octet_length(convert_to(v.value, 'UTF8'))) || convert_to(v.value, 'UTF8'),
           ''::bytea order by v.key collate "C"), ''::bytea)), 'hex')
    from jsonb_each_text(vals) v
$$;

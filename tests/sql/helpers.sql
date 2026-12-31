-- Loaded after the migrations, into the test database only.
set check_function_bodies = off;                           -- they use each other
create schema t;                                           -- tools for the tests
create schema cases;                                       -- the tests. pgTAP runs each one and takes back what it did
create table t.given (name text primary key, body jsonb not null);

create function t.given(name text) returns jsonb language sql stable as $$ select body from t.given g where g.name = given.name $$;

-- Three invented customers stand in the book before anybody types.
create function t.program() returns void language sql as $$
  select private.put_program(t.given('manifest'), t.given('form'), t.given('map'),
    jsonb_build_object('sha', repeat('0', 64), 'object', 'programs/sccv/start', 'objectVersion', 'v0', 'records', jsonb_build_array(
      t.start_row('1', 'ANA EXAMPLE'), t.start_row('2', 'BRUNO EXAMPLE'), t.start_row('3', 'CARLA EXAMPLE'))))
$$;

create function t.start_row(key text, name text) returns jsonb language sql immutable as $$
  select jsonb_build_object('formId', 'customer', 'key', key, 'values', t.vals(name) || jsonb_build_object('code', key))
$$;

-- What a phone sends for a new customer: each box but the number, which the machine finds by itself.
create function t.vals(name text, city text default 'CAMPINAS') returns jsonb language sql immutable as $$
  select jsonb_build_object('name', name, 'address', 'RUA 1', 'city', city, 'postcode', '13010000', 'state', 'SP', 'phone', '00195550101',
                            'rg', '', 'cic', '', 'birthday', '', 'group', 'N')
$$;

create function t.id(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

create type t.shop as (id uuid, key text);
create function t.guest() returns t.shop language sql as $$
  select ((o ->> 'shopId')::uuid, o ->> 'guestCredential')::t.shop from public.open_guest_shop() o
$$;

-- A real shop with an owner and one person who works there.
create function t.real_shop(name text) returns uuid language plpgsql as $$
declare
  s private.shops;
begin
  insert into private.shops (kind, name, program_id, country, time_zone, language)
  values ('shop', real_shop.name, 'sccv', 'BR', 'America/Sao_Paulo', 'pt') returning * into s;
  perform private.start_book(s);
  insert into auth."user" values (name || '-owner'), (name || '-staff');
  insert into private.members values (s.id, name || '-owner', 'owner'), (s.id, name || '-staff', 'staff');
  return s.id;
end $$;

create function t.sign_in(who text) returns void language sql as $$ select set_config('test.uid', coalesce(who, ''), true) $$;

create function t.job(shop uuid, id uuid, more jsonb) returns jsonb language sql stable as $$
  select jsonb_build_object('id', id, 'deviceId', t.id(900), 'shopId', shop, 'placeVersion', 1, 'place', 'cloud',
                            'kind', 'add', 'formId', 'customer', 'formVersion', 1) || more
$$;
create function t.add(s t.shop, id uuid, name text) returns jsonb language sql as $$
  select public.add_job(t.job(s.id, add.id, jsonb_build_object('values', t.vals(name))), s.key)
$$;
-- A change of what the caller sees now.
create function t.edit_of(s t.shop, id uuid, row_key text, vals jsonb) returns jsonb language sql stable as $$
  select t.job(s.id, edit_of.id, jsonb_build_object('kind', 'edit', 'values', vals, 'editsRow',
           jsonb_build_object('key', r.key, 'rowVersion', r.row_version, 'seenHash', r.hash)))
    from private.records r where r.shop_id = s.id and r.form_id = 'customer' and r.key = row_key
$$;
create function t.state(shop uuid, id uuid) returns text language sql stable as $$ select j.state from private.jobs j where j.shop_id = shop and j.id = state.id $$;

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
  select jsonb_build_object('formId', 'customer', 'key', key, 'values', t.vals(name) || jsonb_build_object('code', key, 'group', 'N'))
$$;

-- What a phone sends for a new customer: each box but the number, which the program finds, and the group, which the form says.
create function t.vals(name text, city text default 'CAMPINAS') returns jsonb language sql immutable as $$
  select jsonb_build_object('name', name, 'address', 'RUA 1', 'city', city, 'postcode', '13010000', 'state', 'SP', 'phone', '00195550101',
                            'rg', '', 'cic', '', 'birthday', '')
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

-- `phone`: each page of one person sends its own number. Like on Amplify, SQL does not get the `sid` of the token.
create function t.sign_in(who text, phone text default 'one') returns void language sql as $$
  select set_config('test.uid', coalesce(who, ''), true), set_config('test.jwt', case when who is null then '' else jsonb_build_object('sub', who)::text end, true),
         set_config('request.headers', case when who is null then '' else jsonb_build_object('x-sign-in', overlay(overlay(md5(who || ' ' || phone) placing '4' from 13) placing 'a' from 17)::uuid)::text end, true)
$$;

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

-- ---------- the machine side ----------

create function t.gate() returns text language sql immutable as $$ select repeat('1', 64) $$;
create function t.checker() returns text language sql immutable as $$ select repeat('2', 64) $$;
create function t.keys() returns void language sql as $$
  select private.put_caller('gatekeeper', encode(private.hash_of(t.gate()), 'hex')), private.put_caller('checker', encode(private.hash_of(t.checker()), 'hex'))
$$;

create type t.machine as (shop uuid, fence integer, secret text, reservation uuid, runner integer);

create function t.reserve(shop uuid) returns t.machine language plpgsql as $$
declare
  v_secret text := private.new_secret();
  r jsonb := public.reserve_machine(shop, encode(private.hash_of(v_secret), 'hex'), t.gate());
begin
  if not (r ->> 'mustStart')::boolean then raise exception 'the shop has a machine: %', r; end if;
  return (shop, (r ->> 'fence')::integer, v_secret, (r ->> 'reservationId')::uuid, 1)::t.machine;
end $$;

create function t.ready(m t.machine) returns jsonb language sql as $$
  select public.machine_ready(m.shop, m.fence, m.secret, m.runner, m.reservation, c.rev, c.sha, 1)
    from private.copies c join private.shops s on s.id = c.shop_id and s.head_rev = c.rev where s.id = m.shop
$$;

create function t.boot(shop uuid) returns t.machine language plpgsql as $$
declare
  m t.machine := t.reserve(shop);
begin
  perform public.machine_started(m.reservation, 'vm-' || m.fence, 'https://machine.example', t.gate());
  perform t.ready(m);
  return m;
end $$;

-- The machine goes on, and its next runner says "ready".
create function t.again(m t.machine) returns t.machine language plpgsql as $$
begin
  m.runner := m.runner + 1;
  perform t.ready(m);
  return m;
end $$;

create function t.lose(m t.machine) returns jsonb language sql as $$ select public.machine_lost(m.reservation, t.gate()) $$;
create function t.claim(m t.machine) returns jsonb language sql as $$ select public.claim_next(m.shop, m.fence, m.secret, m.runner) $$;
create function t.checking(m t.machine, c jsonb) returns jsonb language sql as $$
  select public.start_checking(m.shop, m.fence, m.secret, m.runner, (c ->> 'jobId')::uuid, (c ->> 'attempt')::integer)
$$;

create function t.hexes(vals jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(v.key, encode(convert_to(v.value, 'UTF8'), 'hex')), '{}') from jsonb_each_text(vals) v
$$;

-- What a good checker says about a good save of an add or an edit.
create function t.verdict(c jsonb) returns jsonb language plpgsql as $$
declare
  j private.jobs;
  v_add boolean := c ->> 'kind' = 'add';
  v_sha text := encode(private.hash_of((c ->> 'jobId') || (c ->> 'parentRev')), 'hex');
  v_asked jsonb := c #> '{request,values}';
  v_key text := c #>> '{request,editsRow,key}';
  v_vals jsonb;
  n integer;
begin
  select * into strict j from private.jobs x where x.id = (c ->> 'jobId')::uuid and x.shop_id = (c #>> '{request,shopId}')::uuid;
  select count(*) into n from private.records r where r.shop_id = j.shop_id;
  if v_add then
    select (max(r.key::integer) + 1)::text into v_key from private.copy_records r where r.shop_id = j.shop_id;
    v_vals := v_asked || jsonb_build_object('code', v_key);
  else
    select r."values" || coalesce(p."values", '{}') || v_asked into v_vals
      from private.records r left join private.record_private p using (shop_id, form_id, key) where r.shop_id = j.shop_id and r.key = v_key;
  end if;
  return jsonb_build_object('ok', true, 'parentRev', c -> 'parentRev', 'parentSha', c -> 'parentSha', 'sha', v_sha, 'object', 'shops/' || j.shop_id || '/' || v_sha,
    'objectVersion', 'v1', 'mapVersion', c -> 'mapVersion', 'requestHash', encode(j.body_hash, 'hex'), 'diff', '{}'::jsonb, 'evidence', '{"title": "CLIENTES"}'::jsonb,
    'rowChanges', t.rows(), 'otherRows', '{}'::jsonb, 'grew', '{}'::jsonb,
    'records', jsonb_build_object('added', '[]'::jsonb, 'changed', '[]'::jsonb, 'deleted', '[]'::jsonb)
      || jsonb_build_object(case when v_add then 'added' else 'changed' end, jsonb_build_array(jsonb_build_object('formId', 'customer', 'key', v_key, 'values', v_vals, 'other', '[]'::jsonb))),
    'proof', jsonb_build_object('jobId', j.id, 'place', 'cloud', 'kind', j.kind, 'parentRev', c -> 'parentRev', 'sha', v_sha, 'ms', 7420, 'otherFilesChanged', '["CVICLI1.NTX"]'::jsonb,
      'file', 'CVBCLIEN.DBF', 'changedRowKey', v_key, 'fileRowKey', v_key, 'screenRowKey', v_key, 'asked', v_asked, 'screenReadback', v_asked, 'found', v_asked,
      'askedBytes', t.hexes(v_asked), 'foundBytes', t.hexes(v_asked), 'notSeenOnScreen', '[]'::jsonb, 'reopenedSame', true, 'rowsBefore', n, 'rowsAfter', n + v_add::integer)
      || jsonb_build_object(case when v_add then 'oldRowsSame' else 'otherRowsSame' end, true));
end $$;

create function t.check(m t.machine, c jsonb, v jsonb) returns jsonb language sql as $$
  select public.write_check(m.shop, m.fence, (c ->> 'jobId')::uuid, (c ->> 'attempt')::integer, v, t.checker())
$$;
create function t.publish(m t.machine, c jsonb, v jsonb) returns jsonb language sql as $$
  select public.publish(m.shop, m.fence, m.secret, m.runner, (c ->> 'jobId')::uuid, (c ->> 'attempt')::integer, (c ->> 'parentRev')::integer, v ->> 'sha', v -> 'proof')
$$;
-- From the line into the book, as far as the check.
create function t.until_checked(m t.machine) returns jsonb language plpgsql as $$
declare
  c jsonb := t.claim(m);
begin
  perform t.checking(m, c), t.check(m, c, t.verdict(c));
  return c;
end $$;
-- The next job of the line, all the way.
create function t.save(m t.machine) returns jsonb language plpgsql as $$
declare
  c jsonb := t.claim(m);
  v jsonb := t.verdict(c);
begin
  perform t.checking(m, c), t.check(m, c, v);
  return t.publish(m, c, v);
end $$;
create function t.head(shop uuid) returns integer language sql stable as $$ select s.head_rev from private.shops s where s.id = shop $$;
create function t.value(shop uuid, row_key text, field text) returns text language sql stable as $$
  select r."values" ->> field from private.records r where r.shop_id = shop and r.key = row_key
$$;
-- Everything that a save may move, as one text. Two of them are the same when nothing moved.
create function t.picture(shop uuid) returns text language sql stable as $$
  select concat((select s::text from private.shops s where s.id = shop), (select jsonb_agg(j order by j.seq) from private.jobs j where j.shop_id = shop),
    (select jsonb_agg(r order by r.key) from private.records r where r.shop_id = shop), (select jsonb_agg(e order by e.event_no) from private.state_events e where e.shop_id = shop),
    (select count(*) from private.copies c where c.shop_id = shop), (select count(*) from private.copy_records c where c.shop_id = shop))
$$;

-- ---------- undo, restore and desk ----------

create function t.rows(added jsonb default '[]', changed jsonb default '[]', deleted jsonb default '[]') returns jsonb language sql immutable as $$
  select jsonb_build_object('added', added, 'changed', changed, 'deleted', deleted)
$$;
create function t.row(key text, vals jsonb default '{}') returns jsonb language sql immutable as $$
  select jsonb_build_object('formId', 'customer', 'key', key, 'values', vals || jsonb_build_object('code', key), 'other', '[]'::jsonb)
$$;
-- A good verdict for a kind that is not typed from a form.
create function t.bulk(c jsonb, sha text, rows jsonb, proof jsonb) returns jsonb language sql stable as $$
  select jsonb_build_object('ok', true, 'parentRev', c -> 'parentRev', 'parentSha', c -> 'parentSha', 'sha', bulk.sha, 'object', 'x/' || bulk.sha, 'objectVersion', 'v1', 'mapVersion', c -> 'mapVersion',
    'requestHash', encode(j.body_hash, 'hex'), 'diff', '{}'::jsonb, 'evidence', '{}'::jsonb, 'rowChanges', t.rows(), 'records', bulk.rows,
    'proof', jsonb_build_object('jobId', j.id, 'place', 'cloud', 'kind', j.kind, 'parentRev', c -> 'parentRev', 'sha', bulk.sha, 'ms', 900, 'otherFilesChanged', '[]'::jsonb) || bulk.proof)
    from private.jobs j where j.shop_id = (c #>> '{request,shopId}')::uuid and j.id = (c ->> 'jobId')::uuid
$$;
create function t.finish(m t.machine, c jsonb, v jsonb) returns jsonb language plpgsql as $$
begin
  perform t.checking(m, c), t.check(m, c, v);
  return t.publish(m, c, v);
end $$;

create function t.restore(a t.shop, m t.machine, id uuid, rev integer) returns jsonb language plpgsql as $$
declare
  c jsonb;
begin
  perform public.restore_copy(restore.id, restore.rev, t.head(a.id), a.key);
  c := t.claim(m);
  return t.finish(m, c, t.bulk(c, c #>> '{target,sha}', t.rows(), jsonb_build_object('sameAsRev', restore.rev)));
end $$;

-- The preview as the phone gets it, after a machine has made it.
create function t.preview(a t.shop, m t.machine, target uuid) returns jsonb language plpgsql as $$
declare
  n jsonb;
begin
  if public.preview_undo(target, t.head(a.id), a.key) is null then
    n := public.next_preview(m.shop, m.fence, m.secret, m.runner);
    perform public.preview_made(m.shop, m.fence, m.secret, m.runner, (n ->> 'previewId')::uuid, jsonb_build_object('sha', encode(private.hash_of(n ->> 'previewId'), 'hex'), 'object', 'side/copy',
      'diff', jsonb_build_object('deleted', jsonb_build_array(jsonb_build_object('file', 'CVBCLIEN.DBF', 'rowNumber', 4, 'key', n -> 'key', 'before', '{"NOMCLI": "RUI", "TELCLI": "999888777", "OWN": "7"}'::jsonb,
        'after', null, 'beforeBytes', '{"NOMCLI": "525549", "TELCLI": "393939", "OWN": "37"}'::jsonb, 'afterBytes', null)))));
  end if;
  return public.preview_undo(target, t.head(a.id), a.key);
end $$;
create function t.undo_verdict(c jsonb, key text) returns jsonb language sql stable as $$
  select t.bulk(c, c #>> '{preview,sha}', t.rows(deleted => jsonb_build_array(t.row(undo_verdict.key))), jsonb_build_object('goneRowKey', undo_verdict.key, 'laterJobsSame', true))
$$;
create function t.undo(a t.shop, m t.machine, id uuid, target uuid) returns jsonb language plpgsql as $$
declare
  p jsonb := t.preview(a, m, target);
  c jsonb;
begin
  perform public.request_undo(undo.id, (p ->> 'previewId')::uuid, a.key);
  c := t.claim(m);
  return t.finish(m, c, t.undo_verdict(c, p #>> '{gone,0,key}'));
end $$;

create function t.session(a t.shop) returns text language sql stable as $$ select g.id::text from private.guest_sessions g where g.shop_id = a.id and g.first $$;
create function t.claim_here(m t.machine, a t.shop) returns jsonb language sql as $$ select public.claim_next(m.shop, m.fence, m.secret, m.runner, array[t.session(a)]) $$;
-- Somebody sits down, changes these rows and gives the keyboard back.
create function t.desk(a t.shop, m t.machine, id uuid, rows jsonb) returns jsonb language plpgsql as $$
declare
  c jsonb;
begin
  perform public.take_keyboard(desk.id, a.key);
  c := t.claim_here(m, a);
  return t.finish(m, c, t.desk_verdict(c, desk.rows));
end $$;
create function t.desk_verdict(c jsonb, rows jsonb) returns jsonb language sql stable as $$
  select t.bulk(c, encode(private.hash_of(c::text), 'hex'), desk_verdict.rows, jsonb_build_object('changedRowKeys',
    (select coalesce(jsonb_agg(r -> 'key'), '[]') from jsonb_array_elements((desk_verdict.rows -> 'added') || (desk_verdict.rows -> 'changed') || (desk_verdict.rows -> 'deleted')) r)))
$$;

-- The word of the refusal, or null when it went well.
create function t.word(call text) returns text language plpgsql as $$
declare
  w text;
begin
  execute call;
  return null;
exception when others then
  get stacked diagnostics w = pg_exception_detail;
  return sqlstate || ' ' || w;
end $$;

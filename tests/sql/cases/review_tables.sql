-- Points 1 and 2 of the review of PR 1. Each says what should hold, so it is red until the repair.
set search_path = tap, public;

-- The program refuses an undo with a sentence that holds the hidden number. What does staff get?
create function cases.a_refused_preview_keeps_the_hidden_value() returns setof text language plpgsql as $$
declare shop uuid; m t.machine; n jsonb; said text;
begin
  perform t.program(), t.keys();
  shop := t.real_shop('padaria');
  update private.forms f set form = jsonb_set(f.form, array['fields', x.n::text], x.f || '{"hiddenFor": ["staff"]}')
    from (select (o - 1) as n, f from private.forms, jsonb_array_elements(form -> 'fields') with ordinality y(f, o)) x where x.f ->> 'key' = 'phone';
  perform t.sign_in('padaria-staff');
  perform public.add_job(t.job(shop, t.id(1), jsonb_build_object('values', t.vals('RUI EXAMPLE') - 'phone')));
  m := t.boot(shop); perform t.save(m);
  perform public.preview_undo(t.id(1), t.head(shop));
  n := public.next_preview(m.shop, m.fence, m.secret, m.runner);
  perform public.preview_made(m.shop, m.fence, m.secret, m.runner, (n ->> 'previewId')::uuid, '{"reason": "TELEFONE 00195550101 EM USO"}');
  begin
    perform public.preview_undo(t.id(1), t.head(shop));
  exception when others then get stacked diagnostics said = message_text;
  end;
  return next unalike(said, '%00195550101%', 'staff does not read the hidden number in: ' || said);
end $$;

-- A newer form hides a box of records that are in the book already.
create function cases.a_box_that_is_hidden_later_leaves_the_hash() returns setof text language plpgsql as $$
declare shop uuid; form2 jsonb; r jsonb;
begin
  perform t.program(), t.keys();
  shop := t.real_shop('padaria');
  select jsonb_set(f.form, '{version}', '2') into form2 from private.forms f;
  select jsonb_set(form2, array['fields', (o - 1)::text], y.f || '{"hiddenFor": ["staff"]}') into form2 from jsonb_array_elements(form2 -> 'fields') with ordinality y(f, o) where y.f ->> 'key' = 'phone';
  perform private.put_program(t.given('manifest'), form2, jsonb_set(t.given('map'), '{version}', '2'),
    jsonb_build_object('sha', repeat('0', 64), 'object', 'programs/sccv/start', 'objectVersion', 'v0', 'records', '[]'::jsonb));
  perform t.sign_in('padaria-staff');
  r := public.find_records(shop, 'customer', '1') -> 0;
  return next ok(not r -> 'values' ? 'phone', 'the value itself is not shown');
  return next isnt(r ->> 'hash', private.seen_hash((r -> 'values') || '{"phone": "00195550101"}'), 'the hash does not confirm a guess of the hidden number');
end $$;

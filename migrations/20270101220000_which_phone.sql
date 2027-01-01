-- Two phones of one person are two sessions. The token has a number for each sign-in (`sid`), but Amplify takes it out before SQL sees it.
-- So each page makes a random number, keeps it and sends it in the header `x-sign-in`. It only tells the phones of one person apart:
-- whoever sends another one is still the same person with the same rights.

create function private.sign_in() returns text language sql stable set search_path = '' as $$
  select coalesce(substring(nullif(current_setting('request.headers', true), '')::json ->> 'x-sign-in' from '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'), '')
$$;

-- Without a shop it is the only one the caller has. "Not there", "not yours" and "over" end in the same line.
create or replace function private.enter(shop uuid, credential text) returns private.caller
language plpgsql volatile set search_path = '' as $$
declare
  found_shops private.caller[];
  who private.caller;
  v_sign_in text := private.sign_in();
begin
  perform private.only_post();
  if credential is null and (select auth.uid()) is null then
    perform private.refuse(401, 'no_sign_in', 'sign in or open a guest shop');
  end if;
  select array_agg(m) into found_shops from private.my_shops(shop, credential) m;
  if found_shops is null then
    perform private.no_such_shop();
  end if;
  if cardinality(found_shops) > 1 then
    perform private.refuse(409, 'which_shop', 'say which shop');
  end if;
  who := found_shops[1];
  if who.session_id is null then
    insert into private.member_sessions (shop_id, user_id, sign_in) values (who.shop_id, who.user_id, v_sign_in) on conflict do nothing;
    select ms.id into strict who.session_id from private.member_sessions ms where ms.shop_id = who.shop_id and ms.user_id = who.user_id and ms.sign_in = v_sign_in;
  end if;
  return who;
end $$;

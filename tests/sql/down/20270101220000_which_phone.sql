-- The functions from before come back as they were.
set local check_function_bodies = off;
drop function private.sign_in();
create or replace function private.enter(shop uuid, credential text) returns private.caller
language plpgsql volatile set search_path = '' as $$
declare
  found_shops private.caller[];
  who private.caller;
  v_sign_in text := coalesce(auth.jwt() ->> 'sid', '');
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

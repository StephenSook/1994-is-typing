-- Broken on purpose: nobody asks if the caller is still the machine that holds the shop.
create or replace function hold(p_shop uuid, p_fence int, p_secret text) returns shops language plpgsql security definer set search_path = public, pg_temp as $$
declare s shops;
begin
  select * into s from shops where id = p_shop for update;
  return s;
end $$;

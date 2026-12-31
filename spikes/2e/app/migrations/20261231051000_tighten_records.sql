-- Puts back the right rule: a member reads the records of the shops they belong to, and no others.
drop policy records_read on public.records;
create policy records_read on public.records for select to authenticated
  using (shop_id in (select m.shop_id from public.members m where m.user_id = (select auth.uid())));

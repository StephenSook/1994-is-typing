-- On purpose wrong, on the test app only. It shows that the test goes red when one policy lets everyone in.
-- The next file puts the right policy back. Never copy this one.
drop policy records_read on public.records;
create policy records_read on public.records for select to authenticated using (true);

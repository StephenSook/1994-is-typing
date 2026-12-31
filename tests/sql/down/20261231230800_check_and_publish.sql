drop function public.publish(uuid, integer, text, uuid, integer, integer, text, jsonb);
drop function private.apply_kind(private.shops, private.jobs, private.checks, integer);
drop function private.apply_rows(private.shops, private.checks, integer);
drop function private.proof_problem(private.shops, private.jobs, private.checks);
drop function private.typed_problem(private.shops, private.jobs, private.checks);
drop function public.write_check(uuid, integer, uuid, integer, jsonb, text);
drop function public.check_job(uuid, integer, uuid, integer, text);

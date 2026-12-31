-- The questions are answered, so the probe functions go.
drop function public.probe_request();
drop function public.probe_slow(text);
drop function public.probe_error(text);
drop function public.probe_status(text);
drop function public.probe_no_grant();

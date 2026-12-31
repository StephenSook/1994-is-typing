drop function private.end_attempt(private.jobs, text);
drop function private.set_state(uuid, uuid, text, text);
drop function private.place_in_line(private.jobs);
drop table private.drafts, private.wakes, private.state_events, private.attempts, private.jobs, private.devices;

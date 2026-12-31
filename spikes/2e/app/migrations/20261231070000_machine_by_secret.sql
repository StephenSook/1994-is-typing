-- The plan says that a machine never gets an AWS signature, because a signature opens every shop.
-- It calls with the public key and a secret that fits one shop. So the public key may call these two,
-- and the secret inside the function is the only lock. A signature is still needed to reserve a machine.
revoke execute on function public.claim_next(uuid, integer, text), public.publish(uuid, integer, text, uuid, integer, jsonb, text) from service_role;
grant execute on function public.claim_next(uuid, integer, text), public.publish(uuid, integer, text, uuid, integer, jsonb, text) to anon;

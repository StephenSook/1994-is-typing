"""The guest's whole way with sign-in switched off: the page has the public key and nothing else.

Run it after a deploy with app/no-sign-in.jsonc. It first asks whether sign-in is really off.
"""
import hashlib, sys, uuid

import api

b, ok = api.Backend(), True


def show(what, got, want):
    global ok
    ok &= got == want
    print(f"  {what:52}{got}/{want}{'' if got == want else '*'}")


a = b.send("POST", "/auth/sign-in/email", {"email": "2e-owner-a@example.com", "password": api.password("2e-owner-a")})
show("the right password signs in", a.status == 200, False)
print(f"    the sign-in service said {a.status} {a.code}")
shop = b.rpc("open_guest_shop", {})
show("opens a guest shop", shop.status, 200)
mine = {"guest_credential": shop.body["guestCredential"]}
job = {"id": str(uuid.uuid4()), "deviceId": str(uuid.uuid4()), "shopId": shop.body["shopId"], "placeVersion": 1, "place": "cloud", "kind": "add",
       "formId": "customer", "formVersion": 1, "values": {"name": "No Sign In", "phone": "555 0100", "credit_limit": "5"}}
show("sends a job", b.rpc("add_job", {"job": job, **mine}).body.get("state"), "waiting")
secret = uuid.uuid4().hex
fence = b.signed_rpc("reserve_machine", {"shop_id": job["shopId"], "secret_hash": hashlib.sha256(secret.encode()).hexdigest()}).body
held = b.signed_rpc("claim_next", {"shop_id": job["shopId"], "fence": fence, "secret": secret}).body
b.signed_rpc("publish", {"shop_id": job["shopId"], "fence": fence, "secret": secret, "job_id": job["id"], "attempt": held["attempt"], "key": "N1",
                         "receipt": {"place": "cloud", "device": job["deviceId"], "ms": 3, "fields": [{"key": "name", "asked": "No Sign In"}]}})
show("reads it back", b.rpc("read_job", {"job_id": job["id"], **mine}).body.get("state"), "saved")
show("finds the record", len(b.rpc("find_records", {"shop_id": job["shopId"], "form_id": "customer", "query": "no sign", **mine}).body), 1)
show("without the credential the same job", b.rpc("read_job", {"job_id": job["id"]}).status, 401)
show("ends the session", b.rpc("end_guest_session", mine).status, 200)
show("after that the same job", b.rpc("read_job", {"job_id": job["id"], **mine}).status, 404)
sys.exit(0 if ok else 1)

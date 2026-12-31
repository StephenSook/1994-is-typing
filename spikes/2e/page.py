"""Runs the page's own client (apps/web/src/phone/backend.ts) against the deployed test backend.

    pnpm install --frozen-lockfile        once, from the repo root
    python3 spikes/2e/page.py
"""
import hashlib, os, subprocess, sys, uuid

import api

b, secret = api.Backend(), uuid.uuid4().hex
opened = b.rpc("open_guest_shop", {})
if opened.status == 429:
    raise SystemExit("the limit on new guest shops is still on from the last run, wait one minute")
shop = opened.body
job = {"id": str(uuid.uuid4()), "deviceId": str(uuid.uuid4()), "shopId": shop["shopId"], "placeVersion": 1, "place": "cloud", "kind": "add",
       "formId": "customer", "formVersion": 1, "values": {"name": "Saved Guest", "phone": "555 0111", "credit_limit": "5"}}
b.rpc("add_job", {"job": job, "guest_credential": shop["guestCredential"]})
machine = {"shop_id": shop["shopId"], "secret": secret}
machine["fence"] = b.signed_rpc("reserve_machine", {"shop_id": shop["shopId"], "secret_hash": hashlib.sha256(secret.encode()).hexdigest()}).body
held = b.signed_rpc("claim_next", machine).body
b.signed_rpc("publish", {**machine, "job_id": job["id"], "attempt": held["attempt"], "key": "P1", "receipt": {
    "place": "cloud", "device": job["deviceId"], "ms": 4, "fields": [{"key": k, "asked": v, "found": v} for k, v in job["values"].items()]}})
web = api.HERE.parents[1] / "apps" / "web"
done = subprocess.run(["pnpm", "--dir", str(web), "exec", "vitest", "run", "--globals", "--root", str(api.HERE), "--environment", "node", "--reporter", "verbose"],
                      env={**os.environ, "SPIKE_URL": b.url, "SPIKE_KEY": b.key, "SPIKE_SHOP": shop["shopId"], "SPIKE_CREDENTIAL": shop["guestCredential"], "SPIKE_JOB": job["id"]})
sys.exit(done.returncode)

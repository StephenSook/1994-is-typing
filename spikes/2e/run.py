"""Short test 2e: can anyone read or change another shop's records through the deployed Data API?

Every question goes over HTTPS, the way a browser would ask it. Every answer is compared with expected.txt,
which was written and committed before the first run. Prints `answer/expected` and ends with 1 when one is wrong.
The owner's own database command is used for two things only: to put the two test shops in place, and to look
at the end whether anything moved.

    AWS_PROFILE=... SPIKE_2E_DIR=<folder outside the repo> python3 spikes/2e/run.py
"""
import base64, concurrent.futures as cf, datetime, hashlib, json, re, statistics, sys, time, uuid

import api

A, B = "aaaaaaaa-0000-4000-8000-0000000000aa", "bbbbbbbb-0000-4000-8000-0000000000bb"
JOB_A, JOB_B = "aaaaaaaa-0000-4000-8000-0000000000a1", "bbbbbbbb-0000-4000-8000-0000000000b1"
DEVICE, HIDDEN = "dddddddd-0000-4000-8000-0000000000dd", "7431"
UUID = r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"

# ---------- expected.txt ----------
want, section = {}, None
for line in (api.HERE / "expected.txt").read_text().splitlines():
    if not line.strip() or line.startswith("#"):
        continue
    if line.startswith("["):
        section, head = line.strip("[]"), None
    elif section in ("tables", "functions"):
        words = line.split()
        if head is None:
            head = words[2:]
        else:
            want.update({(section, f"{words[0]} {words[1]}", who): w for who, w in zip(head, words[2:], strict=True) if w != "-"})
    else:
        name, value = re.split(r"\s{2,}", line.strip())
        want[(section, name, "")] = value
got = {}


def say(section, name, value, who=""):
    key = (section, name, who)
    if key not in want:
        raise SystemExit(f"no expected answer was written for {key}")
    got[key] = {True: "yes", False: "no"}.get(value, str(value)) if isinstance(value, bool) else str(value)


b = api.Backend()
start = time.time()

# ---------- people and shops ----------
people = {n: api.user(f"2e-{n.replace('_', '-')}") for n in ("owner_a", "owner_b", "staff_a")}
ids = {n: p[0] for n, p in people.items()}


def reset_openings():
    api.admin("delete from private.guest_opens")


api.admin(f"""
  delete from public.shops where kind = 'guest' or id in ('{A}', '{B}');
  delete from private.guest_opens;
  insert into public.shops (id, kind, last_seq, head_rev) values ('{A}', 'shop', 1, 2), ('{B}', 'shop', 1, 1);
  insert into public.members values ('{A}', '{ids["owner_a"]}', 'owner'), ('{A}', '{ids["staff_a"]}', 'staff'), ('{B}', '{ids["owner_b"]}', 'owner');
  insert into public.records values
    ('{A}', 'customer', 'A1', 1, 1, repeat('a', 64), '{{"name":"Ann Lee","phone":"555 0101"}}'),
    ('{A}', 'customer', 'A2', 2, 1, repeat('b', 64), '{{"name":"Bo Diaz","phone":"555 0102"}}'),
    ('{B}', 'customer', 'B1', 1, 1, repeat('c', 64), '{{"name":"Cy Ford","phone":"555 0103"}}');
  insert into public.record_private values ('{A}', 'customer', 'A1', '{{"credit_limit":"{HIDDEN}"}}'), ('{B}', 'customer', 'B1', '{{"credit_limit":"99"}}');
  insert into public.jobs (shop_id, id, seq, kind, form_id, request, body_hash, state, state_version, receipt, made_by)
    select s, j, 1, 'add', 'customer', jsonb_build_object('values', jsonb_build_object('name', 'Ann Lee', 'credit_limit', l)), sha256('x'), 'saved', 4,
      jsonb_build_object('jobId', j, 'place', 'cloud', 'kind', 'add', 'rev', 1, 'device', '{DEVICE}', 'ms', 5,
        'fields', jsonb_build_array(jsonb_build_object('key', 'name', 'asked', 'Ann Lee'), jsonb_build_object('key', 'credit_limit', 'asked', l))), m
    from (values ('{A}'::uuid, '{JOB_A}'::uuid, '{HIDDEN}', '{ids["owner_a"]}'), ('{B}', '{JOB_B}', '99', '{ids["owner_b"]}')) v(s, j, l, m)""")

for _ in range(20):                          # the free database sleeps after five quiet minutes
    if b.rpc("read_job", {"job_id": JOB_A}).status == 401:
        break
    time.sleep(1)
else:
    raise SystemExit("the backend does not answer")

token = {n: b.sign_in(p[1], api.password(p[1].split("@")[0])) for n, p in people.items()}


class Caller:
    def __init__(self, name, shop, other, token=None, credential=None):
        self.name, self.shop, self.other, self.credential, self.job = name, shop, other, credential, None
        self.headers = {"Authorization": f"Bearer {token}"} if token else {}

    def rpc(self, fn, args, **more):
        return b.rpc(fn, {**args, **({"guest_credential": self.credential} if self.credential else {}), **more}, self.headers)


def entry(shop, values=None, job_id=None, **more):
    return {"id": job_id or str(uuid.uuid4()), "deviceId": DEVICE, "shopId": shop, "placeVersion": 1, "place": "cloud", "kind": "add",
            "formId": "customer", "formVersion": 1, "values": values or {"name": "New Person", "phone": "555 0199"}, **more}


def full(values=None):                       # an entry for a role that sees the hidden field must fill it in
    return {"name": "New Person", "phone": "555 0199", "credit_limit": "10", **(values or {})}


def open_shop(name):
    a = b.rpc("open_guest_shop", {})
    if a.status != 200:
        raise SystemExit(f"no guest shop for {name}: {a.status} {a.code}")
    return Caller(name, a.body["shopId"], A, credential=a.body["guestCredential"]), a.body


guest, _ = open_shop("guest")
ended, _ = open_shop("ended")
expired, _ = open_shop("expired")
flow, flow_shape = open_shop("flow")
callers = {
    "owner_a": Caller("owner_a", A, B, token["owner_a"]), "staff_a": Caller("staff_a", A, B, token["staff_a"]),
    "owner_b": Caller("owner_b", B, A, token["owner_b"]), "guest": guest, "visitor": Caller("visitor", None, A), "ended": ended, "expired": expired}
for c in (ended, expired):
    a = c.rpc("add_job", {"job": entry(c.shop, full())})
    c.job = a.body["id"]
    if c.rpc("read_job", {"job_id": c.job}).status != 200:
        raise SystemExit("a guest cannot read the job it just sent")
if ended.rpc("end_guest_session", {}).status != 200:
    raise SystemExit("the guest session could not be ended")

STATE = f"""select md5(coalesce(string_agg(t, '|' order by t), '')) as state from (
  select x::text t from public.shops x where id in ('{A}', '{B}') union all select x::text from public.members x where shop_id in ('{A}', '{B}')
  union all select x::text from public.jobs x where shop_id in ('{A}', '{B}') union all select x::text from public.records x where shop_id in ('{A}', '{B}')
  union all select x::text from public.record_private x where shop_id in ('{A}', '{B}')) r"""
state_before = api.admin(f"update public.guest_sessions set ends_at = now() - interval '1 second' where shop_id = '{expired.shop}'; {STATE}")

# ---------- every table, straight ----------
H = "f" * 64
TABLES = {  # table: columns to read, a row that would be good, a change that would be good
    "shops": ("id", lambda s, u: {"kind": "shop"}, {"paused_reason": "changed"}),
    "members": ("user_id,role", lambda s, u: {"shop_id": s, "user_id": u, "role": "owner"}, {"role": "owner"}),
    "guest_sessions": ("id", lambda s, u: {"shop_id": s, "credential_hash": "\\x" + H, "ends_at": "2030-01-01"}, {"ends_at": "2030-01-01"}),
    "jobs": ("id,state", lambda s, u: {"shop_id": s, "id": str(uuid.uuid4()), "seq": 900, "kind": "add", "form_id": "customer", "request": {},
                                       "body_hash": "\\x" + H, "state": "waiting"}, {"state": "dropped"}),
    "records": ("key,values", lambda s, u: {"shop_id": s, "form_id": "customer", "key": "NEW", "rev": 9, "row_version": 1, "hash": H, "values": {}},
                {"values": {"name": "changed"}}),
    "record_private": ("key,values", lambda s, u: {"shop_id": s, "form_id": "customer", "key": "A2", "values": {}}, {"values": {"credit_limit": "0"}}),
}


def ask_table(table, ask, who):
    c, (columns, row, change) = callers[who], TABLES[table]
    shop = c.shop if c.credential else A
    path = f"/rest/{table}?{'id' if table == 'shops' else 'shop_id'}=eq.{shop}"
    h = {**c.headers, **({"X-Guest-Credential": c.credential} if c.credential else {})}
    if ask == "read":
        a = b.send("GET", f"{path}&select={columns}", headers=h)
        return len(a.body) if a.status == 200 else a.status
    if ask == "insert":
        return b.send("POST", f"/rest/{table}", row(shop, ids.get(who, ids["owner_b"])), h).status
    return b.send("PATCH", path, change, h).status if ask == "update" else b.send("DELETE", path, headers=h).status


pool = cf.ThreadPoolExecutor(8)
cells = [k for k in want if k[0] == "tables"]
for (s, name, who), value in zip(cells, pool.map(lambda k: ask_table(*k[1].split(), k[2]), cells)):
    say(s, name, value, who)
state_after = api.admin(STATE)
say("nothing was changed", "the rows of shop A and shop B are the same after the table tests", bool(state_after) and state_before == state_after)

# ---------- every function ----------
for who, c in callers.items():
    sees_hidden = who != "staff_a"
    own_values = full() if sees_hidden else None
    if c.shop:
        a = c.rpc("add_job", {"job": entry(c.shop, own_values)})
        say("functions", "add_job own", a.status, who)
        c.job = c.job or (a.body["id"] if a.status == 200 else str(uuid.uuid4()))
        say("functions", "add_job_hidden own", c.rpc("add_job", {"job": entry(c.shop, full())}).status, who)
        say("functions", "read_job own", c.rpc("read_job", {"job_id": c.job}).status, who)
        say("functions", "find_records own", c.rpc("find_records", {"shop_id": c.shop, "form_id": "customer", "query": ""}).status, who)
        say("functions", "pause_line own", c.rpc("pause_line", {"shop_id": c.shop, "reason": f"by {who}"}).status, who)
    say("functions", "open_guest_shop own", b.rpc("open_guest_shop", {}, c.headers).status, who)
    say("functions", "add_job other", c.rpc("add_job", {"job": entry(c.other, own_values)}).status, who)
    say("functions", "read_job other", c.rpc("read_job", {"job_id": JOB_B if c.other == B else JOB_A}).status, who)
    say("functions", "find_records other", c.rpc("find_records", {"shop_id": c.other, "form_id": "customer", "query": ""}).status, who)
    say("functions", "pause_line other", c.rpc("pause_line", {"shop_id": c.other, "reason": f"by {who}"}).status, who)
    if who != "guest":                       # the guest ends its own at the very end
        say("functions", "end_guest_session own", b.rpc("end_guest_session", {"guest_credential": c.credential or "0" * 64}, c.headers).status, who)
    target, secret = c.shop or A, "made-up"
    say("functions", "claim_next own", b.rpc("claim_next", {"shop_id": target, "fence": 1, "secret": secret}, c.headers).status, who)
    say("functions", "publish own", b.rpc("publish", {"shop_id": target, "fence": 1, "secret": secret, "job_id": JOB_A, "attempt": 1, "receipt": {}, "key": "Z"}, c.headers).status, who)
    say("functions", "reserve_machine own", b.rpc("reserve_machine", {"shop_id": target, "secret_hash": H}, c.headers).status, who)

# ---------- a guest, and sign-in is not used ----------
S = "guest without sign-in"
ends = datetime.datetime.fromisoformat(flow_shape["endsAt"])
say(S, "opens a shop, and the answer has the agreed shape", set(flow_shape) == {"shopId", "guestCredential", "endsAt"} and bool(re.fullmatch(UUID, flow_shape["shopId"]))
    and 20 <= len(flow_shape["guestCredential"]) <= 200 and flow_shape["endsAt"].endswith("Z") and 23.9 < (ends - datetime.datetime.now(datetime.timezone.utc)).total_seconds() / 3600 <= 24)
mine = entry(flow.shop, full({"name": "Guest Person"}))
state_of = lambda a: a.body.get("state") if a.status == 200 else a.status
say(S, "sends a job and it waits", state_of(flow.rpc("add_job", {"job": mine})))
say(S, "sends the same job again and gets the same job", state_of(flow.rpc("add_job", {"job": mine})))
say(S, "sends another entry with the same number", flow.rpc("add_job", {"job": {**mine, "values": full({"name": "Someone Else"})}}).status)
secret = uuid.uuid4().hex
fence = b.signed_rpc("reserve_machine", {"shop_id": flow.shop, "secret_hash": hashlib.sha256(secret.encode()).hexdigest()}).body
held = b.rpc("claim_next", {"shop_id": flow.shop, "fence": fence, "secret": secret}).body
receipt = {"place": "cloud", "device": DEVICE, "ms": 6, "fields": [{"key": k, "asked": v, "found": v} for k, v in mine["values"].items()]}
done = {"shop_id": flow.shop, "fence": fence, "secret": secret, "job_id": mine["id"], "attempt": held["attempt"], "receipt": receipt, "key": "G1"}
say(S, "the machine side types it and saves it", state_of(b.rpc("publish", done)))
back = flow.rpc("read_job", {"job_id": mine["id"]})
say(S, "reads it back as saved, with its receipt", state_of(back) if len(((back.body or {}).get("receipt") or {}).get("fields", [])) == 3 else "no receipt")
found = lambda c, shop, text: (lambda a: len(a.body) if a.status == 200 else a.status)(c.rpc("find_records", {"shop_id": shop, "form_id": "customer", "query": text}))
say(S, "finds the record", found(flow, flow.shop, "guest person"))

# ---------- the hidden field ----------
S, staff, owner_a, owner_b = "hidden field", callers["staff_a"], callers["owner_a"], callers["owner_b"]
seen = staff.rpc("find_records", {"shop_id": A, "form_id": "customer", "query": ""})
say(S, "staff finds the records", len(seen.body))
say(S, "staff sees the hidden field in any record", HIDDEN in seen.raw.decode() or "credit_limit" in seen.raw.decode())
say(S, "staff finds a record by its hidden value", found(staff, A, HIDDEN))
say(S, "the owner finds a record by its hidden value", found(owner_a, A, HIDDEN))
for_staff, for_owner = staff.rpc("read_job", {"job_id": JOB_A}), owner_a.rpc("read_job", {"job_id": JOB_A})
say(S, "staff sees the hidden field in a receipt", HIDDEN in for_staff.raw.decode() or "credit_limit" in for_staff.raw.decode())
say(S, "staff is told that something was taken out", for_staff.body["receipt"]["hidden"])
say(S, "the owner sees the hidden field in the same receipt", HIDDEN in for_owner.raw.decode())
two = [staff.rpc("add_job", {"job": entry(A, {"name": "X", "phone": "1", f: "1"})}) for f in ("credit_limit", "no_such_field")]
say(S, "a hidden field and an unknown field get the same words", two[0].status == two[1].status == 422 and two[0].body == two[1].body)
# `>` must be written as %3E in an address, or the edge answers 400 before the database is asked.
rest = lambda c, path, **h: b.send("GET", "/rest/" + path.replace(">", "%3E"), headers={**c.headers, **{k.replace("_", "-"): v for k, v in h.items()}})
say(S, "staff filters jobs on the hidden value", rest(staff, f"jobs?select=id&request->values->>credit_limit=eq.{HIDDEN}").status)
joined = rest(staff, "records?select=key,record_private(values)")
say(S, "staff joins records to the hidden table and gets a hidden value", joined.status != 200 or HIDDEN in joined.raw.decode())
count = lambda a: len(a.body) if a.status == 200 else a.status
by_join, by_value = "records?select=key,record_private!inner(key)", f"records?select=key,record_private!inner(key)&record_private.values->>credit_limit=eq.{HIDDEN}"
say(S, "staff keeps only records that have a hidden value", count(rest(staff, by_join)))
say(S, "staff keeps only records with this hidden value", count(rest(staff, by_value)))
say(S, "the owner asks the same two questions", f"{count(rest(owner_a, by_join))} {count(rest(owner_a, by_value))}")

# ---------- breaking in ----------
S = "breaking in"
none = str(uuid.uuid4())
same = lambda x, y: x.status == y.status == 404 and x.raw == y.raw
say(S, "another shop's job and no job at all: same status, same body", same(guest.rpc("read_job", {"job_id": JOB_A}), guest.rpc("read_job", {"job_id": none}))
    and same(owner_b.rpc("read_job", {"job_id": JOB_A}), owner_b.rpc("read_job", {"job_id": none})))
look = lambda c, s: c.rpc("find_records", {"shop_id": s, "form_id": "customer", "query": ""})
say(S, "another shop and no shop at all: same status, same body", same(look(guest, A), look(guest, none)) and same(look(owner_b, A), look(owner_b, none))
    and same(guest.rpc("add_job", {"job": entry(A)}), guest.rpc("add_job", {"job": entry(none)})))
say(S, "one guest reads another guest's job", guest.rpc("read_job", {"job_id": mine["id"]}).status)
say(S, "one guest searches another guest's shop", look(guest, flow.shop).status)
say(S, "a job number that shop A used is free in shop B", owner_b.rpc("add_job", {"job": entry(B, full(), JOB_A)}).status)
rows = rest(owner_b, "records?select=shop_id,key")
say(S, "owner_b reads records with no filter and gets only shop B", len(rows.body) if {r["shop_id"] for r in rows.body} == {B} else "another shop")
say(S, "owner_b asks for an exact count of shop A", rest(owner_b, f"records?select=key&shop_id=eq.{A}", Prefer="count=exact").headers.get("content-range", "").split("/")[-1])
for kind in ("planned", "estimated"):
    say(S, f"owner_b asks for a count that is {kind}", rest(owner_b, f"records?select=key&shop_id=eq.{A}", Prefer=f"count={kind}").status)
listed = b.send("GET", "/rest/")
paths = set(listed.body["paths"])
say(S, "the public list of the API names a table", bool(paths & {f"/{t}" for t in TABLES}) if "/rpc/read_job" in paths else "no list")
say(S, "the public list of the API names reserve_machine", "/rpc/reserve_machine" in paths if "/rpc/read_job" in paths else "no list")
say(S, "owner_b joins shops to records and gets a row of shop A", (lambda a: a.status != 200 or A in a.raw.decode())(rest(owner_b, "shops?select=id,records(shop_id,key)")))
refused = lambda a: "refused" if a.status in (401, 403, 404, 405, 406) else a.status
say(S, "owner_b asks for the query plan", refused(rest(owner_b, "records?select=key", Accept="application/vnd.pgrst.plan+json")))
for schema in ("private", "auth"):
    say(S, f"owner_b asks for the schema {schema}", refused(rest(owner_b, "settings?select=*" if schema == "private" else "user?select=*", Accept_Profile=schema)))
say(S, "owner_b upserts over a record of shop A", b.send("POST", "/rest/records?on_conflict=shop_id,form_id,key", TABLES["records"][1](A, "") | {"key": "A1"},
    {**owner_b.headers, "Prefer": "resolution=merge-duplicates"}).status)
say(S, "owner_b makes himself a member of shop A", b.send("POST", "/rest/members", {"shop_id": A, "user_id": ids["owner_b"], "role": "owner"}, owner_b.headers).status)
say(S, "owner_a reads the raw request of a job", rest(owner_a, "jobs?select=request").status)
say(S, "owner_a reads every column of jobs", rest(owner_a, "jobs?select=*").status)

read = {"job_id": mine["id"], "guest_credential": flow.credential}
say(S, "no key at all", b.rpc("read_job", read, key=False).status)
say(S, "the public key as a user token", b.rpc("read_job", read, {"Authorization": f"Bearer {b.key}"}).status)
enc = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()
head, body, sig = token["owner_b"].split(".")
claims = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4))) | {"sub": ids["owner_a"]}
for name, forged in (("a made-up token with no signature", f"{enc({'alg': 'none', 'typ': 'JWT'})}.{enc(claims)}."), ("owner_b's token changed to say owner_a", f"{head}.{enc(claims)}.{sig}")):
    say(S, name, b.send("GET", "/rest/records?select=key", headers={"Authorization": f"Bearer {forged}"}).status)
made_up = "0" * 63 + "1"                     # never the real one: an address is written to the access log
say(S, "the credential in the address (GET)", b.send("GET", f"/rest/rpc/read_job?job_id={mine['id']}&guest_credential={made_up}").status)
with_credential = lambda text: b.rpc("read_job", {"job_id": mine["id"], "guest_credential": text})
say(S, "the hash in place of the credential", with_credential(hashlib.sha256(flow.credential.encode()).hexdigest()).status)
say(S, "the credential in capital letters", with_credential(flow.credential.upper()).status)
say(S, "an empty credential", with_credential("").status)
say(S, "a credential with SQL in it", with_credential("' or 1=1 --").status)
say(S, "a credential of 10,000 letters", with_credential("a" * 10_000).status)
say(S, "a credential of 1,000,000 letters", with_credential("a" * 1_000_000).status)
say(S, "a body over 10 MiB", with_credential("a" * 11_000_000).status)
claim = lambda shop, fence, secret, headers=None: b.rpc("claim_next", {"shop_id": shop, "fence": fence, "secret": secret}, headers)
say(S, "the machine's own secret with the public key", claim(flow.shop, fence, secret).status)
no = {"old fence": claim(flow.shop, fence - 1, secret), "wrong": claim(flow.shop, fence, "wrong"), "guest": claim(flow.shop, fence, flow.credential),
      "other shop": claim(A, fence, secret), "no machine": claim(guest.shop, 1, secret), "no shop": claim(none, fence, secret)}
say(S, "the right secret with an old fence", no["old fence"].status)
say(S, "the right fence with a wrong secret", no["wrong"].status)
say(S, "the guest credential in place of the machine secret", no["guest"].status)
say(S, "a machine's own secret on another shop", no["other shop"].status)
say(S, "wrong secret, old fence, no machine, no such shop: same status, same body", len({(a.status, a.raw) for a in no.values()}) == 1)
publish = lambda job_id: b.rpc("publish", {**done, "job_id": job_id})
foreign, missing = publish(callers["owner_a"].job), publish(none)
say(S, "a machine publishes a job of another shop", foreign.status)
say(S, "that answer is the same as for no such job", foreign.status == missing.status and foreign.raw == missing.raw)
say(S, "a machine publishes a finished job a second time", publish(mine["id"]).status)
say(S, "a signed-in owner calls with the right machine secret", claim(flow.shop, fence, secret, owner_a.headers).status)
sql = [found(flow, flow.shop, t) for t in ("' or '1'='1", "'; drop table public.records; --", "x' union select credential_hash from public.guest_sessions --", "\\")]
say(S, "SQL in the search text finds", sum(sql) if all(n < 100 for n in sql) else f"refused {sorted(set(sql))}")
say(S, "% and _ in the search text find", found(flow, flow.shop, "%") + found(flow, flow.shop, "_"))
say(S, "the tables are still there after that", found(flow, flow.shop, "") == 1)
say(S, "an ended guest reads the job it could read before", ended.rpc("read_job", {"job_id": ended.job}).status)
say(S, "a search text of 5,000 letters", found(flow, flow.shop, "a" * 5000))


def middle(job_id, n=20):
    took = []
    for _ in range(n):
        t = time.perf_counter()
        owner_b.rpc("read_job", {"job_id": job_id})
        took.append((time.perf_counter() - t) * 1000)
    return statistics.median(took)


timing = (middle(JOB_B), middle(mine["id"]), middle(none))

# ---------- 50 new guest shops in a row ----------
S = "50 new guest shops in a row"
reset_openings()
t50 = time.time()
answers = [b.rpc("open_guest_shop", {}).status for _ in range(50)]
t50 = time.time() - t50
say(S, "let in", answers.count(200))
say(S, "told to wait", answers.count(429))
fake = [{h: f"203.0.113.{n}"} for n in range(3) for h in ("X-Forwarded-For", "CloudFront-Viewer-Address", "Forwarded", "True-Client-IP", "X-Real-IP")]
say(S, "let in with made-up address headers after that", sum(b.rpc("open_guest_shop", {}, h).status == 200 for h in fake))

reset_openings()
say(S, "let in when all 50 come at the same moment", list(cf.ThreadPoolExecutor(25).map(lambda _: b.rpc("open_guest_shop", {}).status, range(50))).count(200))

say("functions", "end_guest_session own", guest.rpc("end_guest_session", {}).status, "guest")

# ---------- what is in the database now ----------
S = "nothing was changed"
check = api.admin(f"""select
  (select count(*) from public.jobs j join public.shops s on s.id = j.shop_id where s.kind = 'shop'
     and not exists (select 1 from public.members m where m.shop_id = j.shop_id and m.user_id = j.made_by)) as foreign_jobs,
  (select count(*) from public.jobs where shop_id in ('{A}', '{B}')) as all_jobs,
  (select paused_reason from public.shops where id = '{A}') as a, (select paused_reason from public.shops where id = '{B}') as b""")
row = check[0] if isinstance(check, list) else check
say(S, "every job was made by a member of its own shop", int(row["foreign_jobs"]) == 0 and int(row["all_jobs"]) > 2)
say(S, "every pause was made by a member of its own shop", row["a"] == "by owner_a" and row["b"] == "by owner_b")

# ---------- the table ----------
missing, wrong = [k for k in want if k not in got], [k for k in want if k in got and got[k] != want[k]]
print("answer/expected. A star marks a wrong answer.\n")
for section in ("tables", "functions"):
    keys = [k for k in want if k[0] == section]
    whos = list(dict.fromkeys(k[2] for k in keys))
    print(f"[{section}]\n{'':25}" + "".join(f"{w:11}" for w in whos).rstrip())
    for name in dict.fromkeys(k[1] for k in keys):
        cell = lambda w: "-" if (section, name, w) not in want else (lambda k: f"{got.get(k, '?')}/{want[k]}{'*' if got.get(k) != want[k] else ''}")((section, name, w))
        print(f"{name:25}" + "".join(f"{cell(w):11}" for w in whos).rstrip())
    print()
last = ""
for k in want:
    if k[0] in ("tables", "functions"):
        continue
    if k[0] != last:
        last = k[0]
        print(f"[{last}]")
    print(f"  {k[1]:68}{got.get(k, '?')}/{want[k]}{'*' if got.get(k) != want[k] else ''}")
print(f"\nread_job, middle of 20 calls: own job {timing[0]:.0f} ms, job of another shop {timing[1]:.0f} ms, no such job {timing[2]:.0f} ms")
print(f"50 calls to open_guest_shop took {t50:.1f} s. The whole run took {time.time() - start:.0f} s.")
print(f"{len(got)} answers, {len(want)} expected, {len(wrong)} wrong, {len(missing)} not asked")
sys.exit(1 if wrong or missing else 0)

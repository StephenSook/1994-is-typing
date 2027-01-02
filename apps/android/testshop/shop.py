#!/usr/bin/env python3
"""A small shop for tests: the database functions, the Gatekeeper and the live line of packages/contract, on this computer only.

It never ships and nothing in it is a real old computer. It types on a real empty screen of 1994, letter by letter, as the machine does.
  python3 shop.py [port] [address for the phone]     (8787, 10.0.2.2: how an emulator sees this computer)
What happens next is set from outside, so that a test can make every state:
  POST /test {"mode": "refused", "speed": 0.02, ...}   GET /test = what came in
"""
import asyncio, base64, hashlib, json, os, pathlib, struct, sys, time, uuid

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
HOST = sys.argv[2] if len(sys.argv) > 2 else "10.0.2.2"
SCREENS = json.loads((pathlib.Path(__file__).parent / "screens.json").read_text())
FORM = json.loads((pathlib.Path(__file__).parents[3] / "programs/sccv/form.json").read_text())  # the boxes of the real program, in its order
FIELDS = {f["key"]: (*f["box"]["at"], f["box"].get("mask"), f["kind"] == "number") for f in FORM["fields"]}
PICKED, FIXED = FORM["rowKey"]["box"], {f["key"]: f["fixed"] for f in FORM["fields"] if "fixed" in f}  # the program picks the number, the database fills these in
NEEDED = [f["key"] for f in FORM["fields"] if f["box"]["required"] and f["key"] != PICKED and "fixed" not in f]
CODES = {"refused": "CODIGO JA CADASTRADO", "conflict": "row_changed", "unsure": "strange_screen", "set_aside": "failed_twice"}
START = {
    "mode": "saved",     # how a job ends: saved refused conflict unsure set_aside dropped, or where it stays: waiting typing checking power
    "speed": 0.03,       # seconds for one letter
    "ahead": 2,          # how many are before a job that stays waiting
    "sees": "everything",  # everything no_screen: what this person may see
    "rights": 1,         # the number of this person's rights, in every answer and every picture
    "door": "aws",       # aws practice off old_app starting refused ended
    "net": "good",       # good down refuse (no job is taken, and it says so) unclear (it is done, but the answer is lost) garbled (done, but nobody can read the answer) slow
    "slow": 2.0,         # seconds that every answer takes when net is slow
    "stop_at": None,     # the box where a job in mode typing or power stands still
    "stop_after": 6,     # after so many letters
    "undo": "soon",      # soon: null until the bell was rung after the first question, as the real one. never: always null. Or the word of a refusal
    "find": "good",      # held: the shop thinks about it. Or the word of a refusal: search_too_wide answer_too_large
    "screen": "good",    # held: the picture of the old screen does not come before this is good again
    "hide": None,        # the box that the old screen does not show
    "wish": "good",      # the yes to an undo. held: the shop thinks about it. lost: it is taken, and the answer is lost. refuse: it is not taken
}
control = dict(START)
shops, asked, lines = {}, [], {}


def now_iso(plus): return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + plus))


class Shop:
    def __init__(self):
        self.devices = []
        self.id, self.key, self.jobs, self.rows = str(uuid.uuid4()), "guest-" + uuid.uuid4().hex, {}, {}
        self.sockets = set()
        self.head, self.seq, self.ears, self.previews, self.row, self.frame = 0, 0, set(), {}, 22, 0
        self.made = {}  # the previews that were asked for: True = the machine has made it
        self.power, self.cells, self.colours, self.cursor = "on", None, None, None
        self.show("main-menu")

    def show(self, name):
        s = SCREENS[name]
        self.cells, self.colours, self.cursor = bytearray(base64.b64decode(s["cells"])), bytearray(base64.b64decode(s["colours"])), list(s["cursor"])

    def event(self, **more):
        self.seq += 1
        return {"shopId": self.id, "fence": 1, "seq": self.seq, **more}

    def tell(self, **more):
        if more["t"] == "screen" and control["screen"] == "held": return
        text = json.dumps(self.event(**more))
        for ear in list(self.ears): ear(text)

    def screen(self):
        self.frame += 1
        return dict(t="screen", full=True, frame=self.frame, rows=25, cols=80, cells=base64.b64encode(self.cells).decode(), colours=base64.b64encode(self.colours).decode(), cursor=self.cursor, table="cp860")

    def view(self, j):
        return {k: v for k, v in j.items() if k in ("id", "kind", "state", "stateVersion", "queuePosition", "reason", "receipt")}

    def answer(self, j):
        """Every function gives a job back with its shop."""
        return {**self.view(j), "shopId": self.id, "rightsVersion": control["rights"]}

    def snapshot(self):
        return dict(t="snapshot", headRev=self.head, eventNo=self.seq, rightsVersion=control["rights"], power=self.power, paused=False, jobs=[self.view(j) for j in self.jobs.values()])

    def state(self, j, state, **more):
        for k in ("queuePosition", "reason", "receipt"): j.pop(k, None)
        j.update(state=state, stateVersion=j["stateVersion"] + 1, **more)
        self.tell(t="job", headRev=self.head, **self.view(j))


def row_hash(values): return hashlib.sha256(json.dumps(values, sort_keys=True).encode()).hexdigest()


def masked(text, mask, number=False):
    if not mask: return text
    if number:  # it stands at the right end of its pattern
        out, rest = "", list(text)
        for m in reversed(mask): out = (rest.pop() if m == "9" and rest else m if rest else " ") + out
        return out
    out, rest = "", list(text)
    for m in mask:
        if not rest: break
        out += rest.pop(0) if m == "9" else m
    return out


async def work(shop, j):
    """One job, as the machine does it."""
    c = control
    while True:
        while c["mode"] == "waiting" or shop.power != "on" or any(o is not j and o["state"] in ("typing", "checking") for o in shop.jobs.values()): await asyncio.sleep(0.05)
        if j["state"] != "waiting": return
        break
    shop.state(j, "typing")
    if j["kind"] in ("add", "edit"):
        shop.show("form-open")
        shop.tell(**shop.screen())
        if j["kind"] == "add": j["code"] = str(shop.row + 1)  # the next free number, which only the machine can see
        for key, (row, col, width, mask, number) in FIELDS.items():
            value = j["code"] if key == "code" and j["kind"] == "add" else j["values"].get(key)
            if not value: continue
            shop.tell(t="box", jobId=j["id"], key=key, phase="started")
            shown = masked(value, mask, number)[:width]
            for i, letter in enumerate(shown):
                if c["mode"] in ("typing", "power") and c["stop_at"] == key and i >= c["stop_after"]:
                    if c["mode"] == "power":
                        shop.power = "stopped"
                        shop.tell(t="power", state="stopped")
                        while c["mode"] == "power": await asyncio.sleep(0.05)
                        shop.power = "on"
                        shop.tell(t="power", state="on")
                    while c["mode"] == "typing": await asyncio.sleep(0.05)
                shop.cells[row * 80 + col + i] = letter.encode("cp860", "replace")[0]
                shop.cursor = [row, min(79, col + i + 1)]
                shop.tell(**shop.screen())
                await asyncio.sleep(c["speed"])
            shop.tell(t="box", jobId=j["id"], key=key, phase="matched")
    if c["mode"] in CODES:
        if c["mode"] == "conflict" and j.get("editsRow"):
            r = shop.rows[j["editsRow"]["key"]]
            put(shop, r["key"], {**r["values"], "city": "SOMEWHERE ELSE"})
        return shop.state(j, c["mode"], reason=CODES[c["mode"]])
    if c["mode"] == "dropped": return shop.state(j, "dropped")
    shop.state(j, "checking")
    shop.show("main-menu")
    shop.tell(**shop.screen())
    while c["mode"] == "checking": await asyncio.sleep(0.05)
    await asyncio.sleep(c["speed"] * 10)
    before = len(shop.rows) + 22
    shop.head += 1
    receipt = dict(jobId=j["id"], place="cloud", kind=j["kind"], rev=shop.head, device="yard", file=FORM["file"], ms=7420, hidden=[], fields=[])
    if j["kind"] == "undo":
        gone = shop.jobs[j["targetJobId"]]
        shop.rows.pop(gone.get("row"), None)
        shop.tell(t="record", op="delete", rev=shop.head, formId="customer", key=gone.get("row"), rowVersion=2)
        receipt.update(targetJobId=gone["id"], goneRowKey=gone.get("row"), laterJobsSame=True)
        shop.state(gone, "undone")
    else:
        if j["kind"] == "add":
            shop.row += 1
            j["row"], values = j["code"], {"code": j["code"], **j["values"]}
        else: j["row"], values = j["editsRow"]["key"], {**shop.rows[j["editsRow"]["key"]]["values"], **j["values"]}
        put(shop, j["row"], values)
        receipt["changedRowKey"] = j["row"]
        receipt["fields"] = [dict(key=k, asked=v, shown=masked(v, *FIELDS[k][3:]).strip(), found=v) for k, v in j["values"].items()]
        if j["kind"] == "add": receipt["fields"].insert(0, dict(key=PICKED, shown=j["row"], found=j["row"]))
    for f in receipt["fields"]:
        if f["key"] == c["hide"]:
            f.pop("shown")
            f["notSeenOnScreen"] = True
    receipt.update(rowsBefore=before, rowsAfter=len(shop.rows) + 22)
    shop.state(j, "saved", receipt=receipt)


def put(shop, key, values):
    old = shop.rows.get(key)
    shop.rows[key] = dict(rev=shop.head, formId="customer", key=key, rowVersion=(old["rowVersion"] + 1 if old else 1), hash=row_hash(values), values=values, copy="0" * 64)
    shop.tell(t="record", op="upsert", **{k: v for k, v in shop.rows[key].items() if k != "copy"})


def take(shop, job):
    """The same number is the same job, however often it comes."""
    if job["id"] not in shop.jobs:
        shop.jobs[job["id"]] = j = {**job, "state": "waiting", "stateVersion": 1, "queuePosition": control["ahead"] if control["mode"] == "waiting" else 0}
        shop.tell(t="job", headRev=shop.head, **shop.view(j))
        task = asyncio.get_running_loop().create_task(work(shop, j))
        tasks.add(task); task.add_done_callback(tasks.discard)
    return shop.answer(shop.jobs[job["id"]])


tasks = set()


def rpc(name, a):
    if name in ("open_guest_shop", "join_guest_shop"):
        s = Shop()
        shops[s.key] = s
        return 200, {"shopId": s.id, "guestCredential": s.key, "endsAt": now_iso(7200)}
    s = shops.get(a.get("guest_credential"))
    if s is None: return 401, {"code": "42501"}
    if a.get("shop_id") != s.id: return 400, {"code": "22000", "message": "every client names its shop"}
    if name in ("end_guest_session", "end_guest_shop"): shops.pop(s.key); return 200, True
    if name == "add_job":
        v = a["job"]["values"]
        adds = a["job"]["kind"] == "add"
        if adds and (v.keys() != FIELDS.keys() - {PICKED} - FIXED.keys() or not all(v[k].strip() for k in NEEDED)): return 400, {"code": "22000"}
        s.devices.append(a["job"]["deviceId"])
        return 200, take(s, {**a["job"], "values": {**v, **FIXED}} if adds else a["job"])
    if name == "read_job": return (200, s.answer(s.jobs[a["job_id"]])) if a["job_id"] in s.jobs else (200, None)
    if name == "find_records" and control["find"] != "good": return 422, {"code": "PT422", "details": control["find"], "message": "no"}
    if name == "find_records": return 200, [r for r in s.rows.values() if r["key"] == a["query"] or a["query"].upper() in " ".join(r["values"].values())]
    if name == "keep_mine":
        old = s.jobs[a["job_id"]]
        return 200, take(s, {"id": a["request_id"], "kind": "edit", "values": old["values"], "editsRow": {"key": old["editsRow"]["key"], "rowVersion": a["row_version"], "seenHash": a["seen_hash"]}})
    if name == "preview_undo":
        j = s.jobs[a["target_job_id"]]
        no = "only_an_add" if j["kind"] != "add" else "not_saved" if j["state"] != "saved" else "book_moved" if a["expected_head"] != s.head else control["undo"] if control["undo"] not in ("soon", "never") else None
        if no: return 409, {"code": "PT409", "details": no, "message": "no"}
        if control["undo"] == "never" or not s.made.get(j["id"]):
            s.made.setdefault(j["id"], False)
            return 200, None
        values = j["values"]
        p = dict(previewId=str(uuid.uuid4()), targetJobId=j["id"], expectedHead=s.head, laterJobs=0, endsAt=now_iso(300), gone=[dict(
            file="CVBCLIEN.DBF", rowNumber=int(j["row"]), key=j["row"], before={**values, "code": j["row"]}, after=None, beforeBytes=None, afterBytes=None)])
        s.previews[p["previewId"]] = j["id"]
        return 200, p
    if name == "request_undo" and control["wish"] == "refuse": return 409, {"code": "P0001"}
    if name == "request_undo": return 200, take(s, {"id": a["request_id"], "kind": "undo", "targetJobId": s.previews[a["preview_id"]]})
    return 404, {"code": "PGRST202"}


def door(s):
    kind = control["door"]
    if s is None or kind == "ended": return 401, {}
    if kind == "refused": return 403, {}
    if kind == "old_app": return 426, {"source": "old_app"}
    if kind in ("practice", "off"): return 503, {"source": "practice", "reason": "full" if kind == "practice" else "off"}
    if kind == "starting": return 202, {"source": "starting", "retryAfterSeconds": 2, "waitingFor": "machine"}
    lines[s.id] = s
    # The contract allows only an encrypted address. The debug build of the app opens this one without encryption, and only to this computer.
    return 200, {"source": "aws", "url": f"wss://{HOST}:{PORT}/live/{s.id}", "token": "test", "port": 8080, "endsAt": now_iso(3600), "sees": control["sees"]}


async def live(reader, writer, shop, headers):
    accept = base64.b64encode(hashlib.sha1((headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
    writer.write(f"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\nSec-WebSocket-Protocol: lambda-microvms\r\n\r\n".encode())

    def say(text, code=1):
        data = text.encode() if isinstance(text, str) else text
        n = len(data)
        writer.write(bytes([0x80 | code]) + (bytes([n]) if n < 126 else b"\x7e" + struct.pack(">H", n) if n < 65536 else b"\x7f" + struct.pack(">Q", n)) + data)

    shop.ears.add(say)
    shop.sockets.add(writer)
    say(json.dumps(shop.event(**shop.snapshot())))
    if control["screen"] != "held": say(json.dumps(shop.event(**shop.screen())))
    try:
        while True:
            a, b = await reader.readexactly(2)
            n = b & 127
            if n == 126: n = struct.unpack(">H", await reader.readexactly(2))[0]
            elif n == 127: n = struct.unpack(">Q", await reader.readexactly(8))[0]
            mask, data = await reader.readexactly(4), await reader.readexactly(n)
            data = bytes(c ^ mask[i % 4] for i, c in enumerate(data))
            if a & 15 == 8: say(data, 8); break
            if a & 15 == 9: say(data, 10); continue
            if a & 15 != 1: continue
            t = json.loads(data)["t"]
            if t == "here": say(json.dumps(shop.event(t="here")))
            elif t == "need_snapshot": say(json.dumps(shop.event(**shop.snapshot())))
            elif t == "need_full_screen" and control["screen"] != "held": say(json.dumps(shop.event(**shop.screen())))
    finally: shop.ears.discard(say); shop.sockets.discard(writer)


async def client(reader, writer):
    try:
        while True:
            head = (await reader.readuntil(b"\r\n\r\n")).decode().split("\r\n")
            method, path, _ = head[0].split(" ")
            headers = {k.lower(): v for k, v in (line.split(": ", 1) for line in head[1:] if line)}
            body = await reader.readexactly(int(headers.get("content-length", 0)))
            data = json.loads(body) if body else {}
            if path.startswith("/live/") and "sec-websocket-key" in headers: return await live(reader, writer, lines[path[6:]], headers)
            if path == "/test":
                if method == "POST": control.update({**(START if data.get("reset") else {}), **{k: v for k, v in data.items() if k in START}})
                if data.get("reset"): asked.clear()
                if data.get("screen") == "good":
                    for s in shops.values(): s.tell(**s.screen())
                if data.get("head"):  # somebody else's entry gets into the book
                    for s in shops.values():
                        if data.get("rows") == "gone": s.kept, s.rows = s.rows, {}  # and takes every record out of it
                        if data.get("rows") == "back": s.rows = s.kept
                        s.head += 1
                        s.tell(t="record", op="delete", rev=s.head, formId="customer", key="1", rowVersion=2)
                if data.get("cut"):  # every open line breaks
                    for s in shops.values():
                        for w in s.sockets: w.close()
                status, answer = 200, {"control": control, "asked": asked, "jobs": [{**{k: j.get(k) for k in ("id", "kind", "state", "values")}, "shopId": s.id} for s in shops.values() for j in s.jobs.values()],
                                       "devices": [d for s in shops.values() for d in s.devices], "keys": list(shops)}
            else:
                asked.append(path)
                if control["net"] == "down": return
                if path == "/door": status, answer = door(next((s for s in shops.values() if s.id == data["shopId"] and s.key == data.get("guestCredential")), None))
                elif path == "/wake":
                    status, answer = 200, {"state": "on"}
                    for s in shops.values():
                        if s.id == data["shopId"]: s.made = {k: True for k in s.made}
                elif control["net"] == "refuse" and path.endswith("_job") and "job" in data: status, answer = 400, {"code": "23514"}
                elif path.startswith("/rest/rpc/"):
                    while control["wish"] == "held" and path.endswith("/request_undo"): await asyncio.sleep(0.05)
                    while control["find"] == "held" and path.endswith("/find_records"): await asyncio.sleep(0.05)
                    status, answer = rpc(path[10:], data)
                else: status, answer = 404, {}
                if control["net"] == "slow": await asyncio.sleep(control["slow"])
                if control["wish"] == "lost" and path.endswith("/request_undo"): return
                if control["net"] == "unclear" and path.endswith("/add_job"): return
            text = json.dumps(answer).encode()
            if control["net"] == "garbled" and path.endswith("/add_job"): text = text[:20]
            writer.write(f"HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {len(text)}\r\n\r\n".encode() + text)
            await writer.drain()
    except (asyncio.IncompleteReadError, ConnectionError): pass
    finally: writer.close()


async def main():
    global PORT
    server = await asyncio.start_server(client, "127.0.0.1", PORT)
    PORT = server.sockets[0].getsockname()[1]  # 0 = any free one
    print(f"test shop on {PORT}", flush=True)
    async with server: await server.serve_forever()


if __name__ == "__main__":
    # A test that dies must not leave this one behind.
    async def watched():
        parent = os.getppid()
        job = asyncio.ensure_future(main())
        while os.getppid() == parent and not job.done(): await asyncio.sleep(1)
        job.cancel()
    try: asyncio.run(watched())
    except (KeyboardInterrupt, asyncio.CancelledError): pass

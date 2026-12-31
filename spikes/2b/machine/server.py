"""Spike 2b, inside the machine: the old program, one socket on 8080, the AWS hooks on 9000.

Test code. It answers what we must know before the real runner is written: what sleeps, what wakes, and what the
clock says after it.
"""
import asyncio, datetime, hashlib, json, os, secrets, time, zoneinfo
from aiohttp import WSMsgType, web
from old import Old

HOOKS = "/aws/lambda-microvms/runtime/v1/"
TICKS = 0x46C  # the old computer's own clock: ticks since midnight, then one byte: midnights nobody counted yet
A_DAY = 0x1800B0
seen = []  # every hook with the time it came
sockets = set()
fresh = {"id": "made in the picture, not in the machine", "day": None, "zone": "UTC", "start_ms": None}
old = None


def now():
    """The shop's own time. The old program shows and stores this date, never the machine's."""
    return datetime.datetime.now(zoneinfo.ZoneInfo(fresh["zone"]))


def start(zone="UTC"):
    global old
    if old:
        old.stop()
    began = time.monotonic()
    fresh["zone"] = os.environ["TZ"] = zone
    old = Old("/p", ["set CLIPPER=F40", "SCCV.EXE"], 860, {"keyboard_layout": "po 860"})
    assert old.wait_for("Clientes"), "no main menu"
    fresh["day"] = now().date()
    fresh["start_ms"] = round((time.monotonic() - began) * 1000)


def old_seconds():
    return int.from_bytes(old.read(TICKS, 4), "little") * 86400 / A_DAY


def set_old_clock(at=None):
    """The old computer stood still while the machine slept. Tell it the time, and how many midnights it missed."""
    at = at or now()
    missed = (at.date() - fresh["day"]).days
    seconds = (at - at.replace(hour=0, minute=0, second=0, microsecond=0)).total_seconds()
    before = old_seconds()
    old.write(TICKS, int(seconds * A_DAY / 86400).to_bytes(4, "little") + bytes([min(max(missed, 0), 255)]))
    fresh["day"] = at.date()
    return {"behind_s": round(seconds + 86400 * missed - before, 1), "missed_days": missed}


def state():
    lines = old.text()
    with open("/proc/uptime") as f:
        up = float(f.read().split()[0])
    with open("/proc/meminfo") as f:
        memory = {k: int(v.split()[0]) // 1024 for k, v in (line.split(":") for line in f) if k in ("MemTotal", "MemAvailable")}
    return {
        "wall": now().isoformat(), "monotonic": time.monotonic(), "boottime": time.clock_gettime(time.CLOCK_BOOTTIME), "uptime": up,
        "old_clock_s": round(old_seconds(), 1), "cursor": old.frame()["cursor"], "screen": lines,
        "screen_sha": hashlib.sha256("\n".join(lines).encode()).hexdigest(), "id": fresh["id"], "zone": fresh["zone"], "start_ms": fresh["start_ms"], "hooks": seen,
        "memory_mb": memory, "cpus": os.cpu_count(), "sockets": len(sockets),
    }


async def hook(request):
    name = request.match_info["name"]
    body = await request.text()
    entry = {"hook": name, "at": now().isoformat(), "body": body[:300]}
    seen.append(entry)
    print("hook", json.dumps(entry), flush=True)
    if name == "run":
        # The picture was taken with an emulator running, so its pages are warm. The shop gets a new one, in its own time.
        fresh["id"] = secrets.token_hex(8)
        payload = json.loads(json.loads(body).get("runHookPayload") or "{}")
        await asyncio.to_thread(start, payload.get("zone", "UTC"))
    if name == "resume":
        entry["clock"] = await asyncio.to_thread(set_old_clock)
    if name in ("suspend", "terminate"):
        for ws in list(sockets):
            await ws.send_json({"t": "hook", "hook": name, "at": entry["at"]})
    return web.json_response({})


async def do(message):
    if "type" in message:
        await asyncio.to_thread(old.type, message["type"])
    if "press" in message:
        await asyncio.to_thread(lambda: old.press(*message["press"], wait=0.3))
    if "pretend" in message:  # the clock of a day we cannot wait for
        return {"clock": await asyncio.to_thread(set_old_clock, datetime.datetime.fromisoformat(message["pretend"]))}
    return await asyncio.to_thread(state)


async def ask(request):
    return web.json_response(await do(await request.json()))


async def look(_):
    return web.json_response(await asyncio.to_thread(state))


async def socket(request):
    # AWS reads its own three protocols from the list. The browser needs one of them back.
    ws = web.WebSocketResponse(protocols=("lambda-microvms",))
    await ws.prepare(request)
    sockets.add(ws)
    try:
        await ws.send_json({"t": "hello", "protocol": ws.ws_protocol, "offered": request.headers.get("Sec-WebSocket-Protocol", "")[:15]})
        async for m in ws:
            if m.type != WSMsgType.TEXT:
                continue
            message = json.loads(m.data)
            answer = await do(message) if set(message) - {"n"} else {"wall": now().isoformat()}
            await ws.send_json({"n": message.get("n"), **answer})
    finally:
        sockets.discard(ws)
    return ws


async def main():
    await asyncio.to_thread(start)
    page, hooks = web.Application(), web.Application()
    page.add_routes([web.get("/", look), web.get("/state", look), web.post("/do", ask), web.get("/ws", socket)])
    hooks.add_routes([web.post(HOOKS + "{name}", hook)])
    for app, port in ((page, 8080), (hooks, 9000)):
        runner = web.AppRunner(app)
        await runner.setup()
        await web.TCPSite(runner, "0.0.0.0", port).start()
    print("ready", flush=True)
    await asyncio.Event().wait()


asyncio.run(main())

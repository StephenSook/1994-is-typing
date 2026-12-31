"""Spike 2b, from outside: start real machines and measure them.

python check.py main | idle | quiet | browser | list | age SECONDS | long SECONDS | many NUMBER
Every machine gets a time limit and is stopped at the end, also after an error. No key is ever printed.
"""
import asyncio, datetime, json, os, statistics, subprocess, sys, time, urllib.error, urllib.request
import websockets

REGION, NAME = "us-east-1", "1994-is-typing-spike-2b"
NET = f"arn:aws:lambda:{REGION}:aws:network-connector:aws-network-connector:"
ENV = {**os.environ, "AWS_PAGER": "", "AWS_DEFAULT_REGION": REGION}
report = {"at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")}


def aws(*args):
    r = subprocess.run(["aws", "lambda-microvms", *args, "--output", "json"], capture_output=True, text=True, env=ENV)
    if r.returncode:
        raise RuntimeError(f"{args[0]}: {r.stderr.strip()[-300:]}")
    return json.loads(r.stdout or "{}")


class Machine:
    def __init__(self, seconds, idle=900, asleep=1800, resume=True):
        image = next(i for i in aws("list-microvm-images")["items"] if i["name"] == NAME)["imageArn"]
        self.asked = time.time()
        got = aws("run-microvm", "--image-identifier", image, "--ingress-network-connectors", NET + "HTTP_INGRESS",
                  "--egress-network-connectors", NET + "INTERNET_EGRESS", "--maximum-duration-in-seconds", str(seconds),
                  "--idle-policy", json.dumps({"autoResumeEnabled": resume, "maxIdleDurationSeconds": idle, "suspendedDurationSeconds": asleep}),
                  "--run-hook-payload", json.dumps({"zone": "America/New_York"}))
        self.id, self.host = got["microvmId"], got["endpoint"]
        self.accepted = time.time()
        self.key = self.new_key({"port": 8080})

    def new_key(self, ports):
        got = aws("create-microvm-auth-token", "--microvm-identifier", self.id, "--expiration-in-minutes", "60", "--allowed-ports", json.dumps([ports]))
        token = got["authToken"]
        return token if isinstance(token, str) else next(iter(token.values()))

    def state_name(self):
        return aws("get-microvm", "--microvm-identifier", self.id)["state"]

    def wait_state(self, want, limit=90):
        end = time.time() + limit
        while time.time() < end:
            name = self.state_name()
            if name == want:
                return
            time.sleep(0.5)
        raise RuntimeError(f"still {name}, wanted {want}")

    def http(self, path="/state", body=None, key="", port=8080, limit=30, host=None):
        headers = {"Content-Type": "application/json", "X-aws-proxy-port": str(port)}
        if key is not None:
            headers["X-aws-proxy-auth"] = key or self.key
        r = urllib.request.Request(f"https://{host or self.host}{path}", None if body is None else json.dumps(body).encode(), headers)
        try:
            with urllib.request.urlopen(r, timeout=limit) as a:
                return a.status, json.loads(a.read())
        except urllib.error.HTTPError as e:
            return e.code, e.read()[:200].decode(errors="replace")

    def until_up(self, limit=60):
        end = time.time() + limit
        while time.time() < end:
            try:
                code, got = self.http(limit=10)
                if code == 200:
                    return got
            except OSError:
                pass
            time.sleep(0.1)
        raise RuntimeError("never answered")

    def socket(self):
        return websockets.connect(f"wss://{self.host}/ws", open_timeout=20, ping_interval=None,
                                  subprotocols=["lambda-microvms", f"lambda-microvms.authentication.{self.key}", "lambda-microvms.port.8080"])

    def stop(self):
        try:
            aws("terminate-microvm", "--microvm-identifier", self.id)
        except RuntimeError as e:
            print("stop:", e)


def box(state):
    return next(line for line in state["screen"] if "Nome..." in line)


async def main():
    m = Machine(3600)
    try:
        first = m.until_up()
        report["start"] = {"accepted_s": round(m.accepted - m.asked, 2), "first_answer_s": round(time.time() - m.asked, 2), "emulator_ms": first["start_ms"],
                           "memory_mb": first["memory_mb"], "cpus": first["cpus"], "zone": first["zone"], "hooks": [h["hook"] for h in first["hooks"]]}
        print(json.dumps(report["start"]))
        # open a customer form and leave a half typed name in it
        for step in ({"press": ["Enter"]}, {"type": "901"}, {"press": ["Enter"]}, {"type": "S"}, {"type": "A"}):
            m.http("/do", step)
            time.sleep(0.3)
        got = m.http()[1]
        report["date_on_screen"] = [line[line.index("Data:"):][:14] for line in got["screen"] if "Data:" in line]
        print(report["date_on_screen"], box(got))

        report["keys"] = {
            "no_key": m.http(key=None)[0], "bad_key": m.http(key="x" * 40)[0],
            "page_key_on_hook_port": m.http("/aws/lambda-microvms/runtime/v1/run", {}, port=9000)[0],
            "page_key_on_page_port": m.http()[0],
        }
        print(json.dumps(report["keys"]))

        async with m.socket() as ws:
            hello = json.loads(await ws.recv())
            trips = []
            for n in range(40):
                t = time.perf_counter()
                await ws.send(json.dumps({"n": n}))
                await ws.recv()
                trips.append((time.perf_counter() - t) * 1000)
            report["socket"] = {"protocol": hello["protocol"], "round_trip_ms_median": round(statistics.median(trips), 1), "round_trip_ms_max": round(max(trips), 1)}
        print(json.dumps(report["socket"]))

        wakes = []
        for n in range(20):
            before = m.http()[1]
            asleep = time.time()
            aws("suspend-microvm", "--microvm-identifier", m.id)
            m.wait_state("SUSPENDED")
            slept_in = time.time() - asleep
            time.sleep(4)
            t = time.time()
            if n % 2:  # odd: a page opens its socket. even: a new job knocks with one web request
                async with m.socket() as ws:
                    await ws.recv()
                    await ws.send(json.dumps({"look": 1}))
                    after = json.loads(await ws.recv())
            else:
                after = m.http()[1]
            took = time.time() - t
            letter = "BCDEFGHIJKLMNOPQRSTU"[n]
            typed = m.http("/do", {"type": letter})[1]
            wakes.append({"by": "socket" if n % 2 else "request", "s": round(took, 2), "sleep_s": round(slept_in, 1), "same_screen": after["screen_sha"] == before["screen_sha"],
                          "same_box": after["cursor"] == before["cursor"], "key_lands": box(typed).count(letter) > box(before).count(letter),
                          "id_same": after["id"] == before["id"], "wall_off_s": round(abs(datetime.datetime.fromisoformat(after["wall"]).timestamp() - time.time()), 1),
                          "clock_fix": after["hooks"][-1].get("clock"), "mono_gain": round(after["monotonic"] - before["monotonic"], 1), "boot_gain": round(after["boottime"] - before["boottime"], 1)})
            print(n, json.dumps(wakes[-1]), flush=True)
        report["wakes"] = wakes

        aws("suspend-microvm", "--microvm-identifier", m.id)
        m.wait_state("SUSPENDED")
        t = time.time()
        aws("resume-microvm", "--microvm-identifier", m.id)
        m.wait_state("RUNNING")
        report["resume_by_api_s"] = round(time.time() - t, 2)
        print("resume by api", report["resume_by_api_s"])

        ws = await m.socket()
        await ws.recv()
        t = time.time()
        await asyncio.to_thread(aws, "terminate-microvm", "--microvm-identifier", m.id)
        heard = []
        try:
            while True:
                heard.append(json.loads(await asyncio.wait_for(ws.recv(), 60)).get("hook"))
        except (websockets.ConnectionClosed, asyncio.TimeoutError) as e:
            report["forced_stop"] = {"heard": heard, "socket_ended_s": round(time.time() - t, 2), "how": type(e).__name__, "code": getattr(getattr(e, "rcvd", None), "code", None)}
        report["forced_stop"]["next_request"] = m.http(limit=20)[0]
        print(json.dumps(report["forced_stop"]))
    finally:
        m.stop()


async def idle():
    """Does an open but silent socket keep a machine awake? And what does the page see when it falls asleep?"""
    m = Machine(900, idle=60)
    try:
        m.until_up()
        ws = await m.socket()
        await ws.recv()
        t, events = time.time(), []
        while time.time() - t < 200:
            try:
                events.append([round(time.time() - t), "message", json.loads(await asyncio.wait_for(ws.recv(), 10)).get("hook")])
            except asyncio.TimeoutError:
                name = m.state_name()
                if not events or events[-1][2] != name:
                    events.append([round(time.time() - t), "state", name])
            except websockets.ConnectionClosed as e:
                events.append([round(time.time() - t), "closed", getattr(e.rcvd, "code", None)])
                break
        events.append([round(time.time() - t), "state", m.state_name()])
        report["idle"] = events
        print(json.dumps(events))
    finally:
        m.stop()


async def age(seconds):
    """Let one machine reach its real age limit, with a socket open near the end."""
    m = Machine(seconds, idle=600, asleep=28800)
    try:
        m.until_up()
        report["age"] = {"asked_s": seconds}
        await asyncio.sleep(max(0, seconds - 90 - (time.time() - m.asked)))
        m.key = m.new_key({"port": 8080})
        ws = await m.socket()
        await ws.recv()
        events = []
        try:
            while time.time() - m.asked < seconds + 120:
                try:
                    events.append([round(time.time() - m.asked, 1), json.loads(await asyncio.wait_for(ws.recv(), 5)).get("hook")])
                except asyncio.TimeoutError:
                    await ws.send(json.dumps({"n": 1}))
        except websockets.ConnectionClosed as e:
            events.append([round(time.time() - m.asked, 1), "closed", getattr(e.rcvd, "code", None)])
        report["age"].update(events=[e for e in events if e[1]], state=m.state_name())
        print(json.dumps(report["age"]))
    finally:
        m.stop()


async def quiet():
    """Who closes a silent socket after a minute: the sleep rule or AWS's own socket limit? And does a small ping keep a machine awake?"""
    async def one(idle, every):
        m = await asyncio.to_thread(Machine, 600, idle)
        try:
            await asyncio.to_thread(m.until_up)
            ws = await m.socket()
            await ws.recv()
            t, n = time.time(), 0
            try:
                while time.time() - t < 170:
                    if every:
                        await ws.send(json.dumps({"n": n}))
                        n += 1
                    try:
                        await asyncio.wait_for(ws.recv(), every or 10)
                        await asyncio.sleep(every or 0)
                    except asyncio.TimeoutError:
                        pass
                end = "still open"
            except websockets.ConnectionClosed as e:
                end = f"closed after {round(time.time() - t)} s, code {getattr(e.rcvd, 'code', None)}"
            await asyncio.sleep(3)
            return {"sleep_after_s": idle, "ping_every_s": every, "socket": end, "machine": await asyncio.to_thread(m.state_name)}
        finally:
            await asyncio.to_thread(m.stop)
    report["quiet"] = await asyncio.gather(one(900, None), one(60, 20), one(60, None))
    print(json.dumps(report["quiet"], indent=1))


async def long(seconds):
    """One machine sleeps for a long time with a half typed form, then a plain request wakes it."""
    m = Machine(seconds + 600, asleep=seconds + 500)
    try:
        m.until_up()
        for step in ({"press": ["Enter"]}, {"type": "901"}, {"press": ["Enter"]}, {"type": "SAMPLE"}):
            m.http("/do", step)
            await asyncio.sleep(0.3)
        before = m.http()[1]
        aws("suspend-microvm", "--microvm-identifier", m.id)
        m.wait_state("SUSPENDED")
        await asyncio.sleep(seconds)
        m.key = m.new_key({"port": 8080})
        t = time.time()
        after = m.http()[1]
        report["long"] = {"asleep_s": seconds, "wake_s": round(time.time() - t, 2), "same_screen": after["screen_sha"] == before["screen_sha"], "same_box": after["cursor"] == before["cursor"],
                          "wall_off_s": round(abs(datetime.datetime.fromisoformat(after["wall"]).timestamp() - time.time()), 1), "clock_fix": after["hooks"][-1].get("clock")}
        report["long"]["box_before"], report["long"]["box_after"] = box(before), box(after)
        t = time.time()
        typed = m.http("/do", {"type": "Z"})[1]
        while box(typed) == box(after) and time.time() - t < 20:  # a key that comes late is not a lost key: say which
            await asyncio.sleep(0.25)
            typed = m.http()[1]
        report["long"]["box_typed"], report["long"]["key_after_s"] = box(typed), round(time.time() - t, 2)
        report["long"]["key_lands"] = box(typed).count("Z") == box(after).count("Z") + 1
        print(json.dumps(report["long"]))
    finally:
        m.stop()


async def many(top):
    """How many machines may run at the same time in this account, and how fast do they come?"""
    up, said = [], None
    try:
        for _ in range(top):
            try:
                up.append(Machine(300))
            except RuntimeError as e:
                said = str(e)[-160:]
                break
        await asyncio.gather(*(asyncio.to_thread(m.until_up) for m in up))
        first = [m.http()[1] for m in up]
        report["many"] = {"asked": top, "running": len(up), "ids_differ": len({f["id"] for f in first}) == len(up), "all_up_s": round(time.time() - up[0].asked, 1), "refused_with": said}
        print(json.dumps(report["many"]))
    finally:
        await asyncio.gather(*(asyncio.to_thread(m.stop) for m in up))


async def browser():
    """The same socket from a real browser page, as our phone page will open it."""
    from playwright.async_api import async_playwright
    m = Machine(600)
    try:
        m.until_up()
        async with async_playwright() as p:
            b = await p.chromium.launch()
            page = await b.new_page()
            await page.goto("https://preview-nbt4--1994-is-typing.amplify.app")  # our own page, so the real origin
            report["browser"] = await page.evaluate("""([url, token]) => new Promise(done => {
              const t = performance.now(), got = {};
              const ws = new WebSocket(url, ['lambda-microvms', 'lambda-microvms.authentication.' + token, 'lambda-microvms.port.8080']);
              ws.onopen = () => { got.opened_ms = Math.round(performance.now() - t); got.protocol = ws.protocol; };
              ws.onmessage = e => { got.first = JSON.parse(e.data); ws.close(); done(got); };
              ws.onclose = e => done({ ...got, closed: e.code });
              setTimeout(() => done({ ...got, timeout: true }), 15000);
            })""", [f"wss://{m.host}/ws", m.key])
            await b.close()
        print(json.dumps(report["browser"]))
    finally:
        m.stop()


if __name__ == "__main__":
    what = sys.argv[1]
    if what == "list":
        print([(m["microvmId"][-6:], m["state"]) for m in aws("list-microvms")["items"]])
    else:
        try:
            number = [int(n) for n in sys.argv[2:3]]
            asyncio.run({"main": main, "idle": idle, "browser": browser, "quiet": quiet, "age": age, "long": long, "many": many}[what](*number))
        finally:
            out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "results")
            os.makedirs(out, exist_ok=True)
            name = "-".join(sys.argv[1:3])
            with open(f"{out}/{name}.json", "w") as f:
                json.dump(report, f, indent=1)

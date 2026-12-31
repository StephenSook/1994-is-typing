"""The machine: one container, one emulator, one line of jobs. It runs until the line is empty or it is killed.

It stops at one named point and waits there, so that `docker kill` always lands on that point. With WAKE
set it goes on when the file `go` appears: the machine that everybody believed dead, back late.
Nothing here cleans up after a kill: the next machine has only the database and the stored copies.

  python3 runner.py          with the settings in the environment
  python3 runner.py --base   start the program once, leave it, and store its files as the first book
"""
import hashlib, json, os, select, shutil, subprocess, sys, time
import psycopg2
from old import NotInBox, RingFull, WrongMode, only_plain_files
from sccv import FILE, Sccv

PROGRAM, WORK, STORE, ASKS, PHONE = "/program", "/tmp/c", "/round/store", "/round/asks", "/round/phone"
START, LETTERS = ["set CLIPPER=F40", "SCCV.EXE"], 860
BOOK = (".DBF", ".DBT", ".NTX", ".MEM")
CHECK_LIMIT = 20.0  # seconds to wait for the checker, then the job ends as unsure and the line goes on
KILL_AT, KILL_KEY = os.environ.get("KILL_AT"), int(os.environ.get("KILL_KEY", 0))


def say(what, **more):
    print(json.dumps({"say": what, "t": time.time(), **more}), flush=True)


def pack(files):
    """The stream the contract hashes. The hash of the stored object is the hash of the book."""
    out = b""
    for name in sorted(files):
        for part in (name.encode(), files[name]):
            out += len(part).to_bytes(8, "little") + part
    return out


def unpack(raw):
    parts, at = [], 0
    while at < len(raw):
        size = int.from_bytes(raw[at : at + 8], "little")
        parts.append(raw[at + 8 : at + 8 + size])
        at += 8 + size
    if at != len(raw) or len(parts) % 2:
        raise ValueError("the copy is cut short")
    return {parts[i].decode(): parts[i + 1] for i in range(0, len(parts), 2)}


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def is_book(name):
    return name.upper().endswith(BOOK)


class Machine:
    def __init__(self):
        self.key = (os.environ["SHOP"], int(os.environ["FENCE"]), os.environ["MACHINE_SECRET"])
        self.db = psycopg2.connect("")  # PGHOST, PGUSER, PGPASSWORD, PGDATABASE
        self.db.autocommit = True
        self.fixed = {n: open(f"{PROGRAM}/{n}", "rb").read() for n in os.listdir(PROGRAM) if not is_book(n) and n != ".gitkeep"}
        self.old, self.first = None, True

    def ask(self, name, *args):
        """Call one database function as this machine: shop, fence and secret go with every call."""
        with self.db.cursor() as c:
            c.execute(f"select {name}({','.join(['%s'] * (3 + len(args)))})", (*self.key, *args))
            return c.fetchone()[0]

    def point(self, name, **more):
        if name == KILL_AT and self.first:
            say("at", point=name, **more)
            while not (os.environ.get("WAKE") and os.path.exists("/round/signal/go")):
                time.sleep(0.05)

    # ---- the book ----
    def load(self):
        """The head book from the store, never what is left on a disk. Then the emulator starts on it."""
        if self.old:
            self.old.stop()
        head = self.ask("read_head")
        raw = open(f"{STORE}/{head['object']}", "rb").read()
        if sha(raw) != head["sha"]:
            raise SystemExit("the stored head book is damaged")
        shutil.rmtree(WORK, ignore_errors=True)
        os.mkdir(WORK)
        for name, data in {**self.fixed, **unpack(raw)}.items():
            with open(f"{WORK}/{name}", "wb") as f:
                f.write(data)
        self.old = Sccv(None, START, LETTERS, work=WORK, keep=True)
        self.old.at_menu()
        self.ask("machine_ready", head["rev"], head["sha"])
        say("loaded", rev=head["rev"])

    def freeze(self):
        """All files of the book as they are, and only while the emulator has none of them open."""
        self.wait_closed()
        found = {n: open(f"{WORK}/{n}", "rb").read() for n in os.listdir(WORK)}
        for name, data in self.fixed.items():
            if found.pop(name, None) != data:
                raise RuntimeError(f"the program changed its own file {name}")
        return pack(found)

    def wait_closed(self, limit=3.0):
        emulator = subprocess.run(["pgrep", "-P", str(self.old.proc.pid)], capture_output=True, text=True, check=True).stdout.strip()
        end = time.time() + limit
        while time.time() < end:
            links = []
            for n in os.listdir(f"/proc/{emulator}/fd"):
                try:
                    links.append(os.readlink(f"/proc/{emulator}/fd/{n}"))
                except FileNotFoundError:
                    pass
            if not any(x.startswith(WORK + "/") for x in links):
                return
            time.sleep(0.01)
        raise RuntimeError("the program keeps a file open")

    def upload(self, raw, name):
        """What S3 does: a copy is there whole or not at all, and a name is never used twice."""
        part = f"{STORE}/.partial-{name}"
        with open(part, "xb") as f:
            f.write(raw[: len(raw) // 2])
            f.flush()
            self.point("mid-upload")
            f.write(raw[len(raw) // 2 :])
            f.flush()
            os.fsync(f.fileno())
        os.link(part, f"{STORE}/{name}")
        os.unlink(part)

    # ---- one job ----
    def type_job(self, job):
        old, number, attempt, values = self.old, job["job"], job["attempt"], job["request"]["values"]
        if sha(self.freeze()) != job["parentSha"]:
            say("reload", why="the book in the emulator is not the parent of this job")
            self.load()
        rows = open(f"{WORK}/{FILE}", "rb").read()
        start, width = int.from_bytes(rows[8:10], "little"), int.from_bytes(rows[10:12], "little")
        code = 1 + max(int(rows[i + 1 : i + 6]) for i in range(start, len(rows) - 1, width))
        keys = old.type_form(code, values, lambda n: n == KILL_KEY and self.point("typing", key=n))
        if (shown := old.read_form()) != values:
            raise RuntimeError(f"before the save key the screen shows {shown}")
        old.save_key()
        old.need("Deseja continuar")
        self.point("after-save-key")
        self.ask("start_checking", number, attempt)
        old.leave()
        self.point("after-leave")
        raw = self.freeze()
        self.point("after-freeze")
        seen = old.reopen(code, lambda: self.point("reopening"))
        if self.freeze() != raw:
            raise RuntimeError("looking at the record changed the book")
        name = f"{number}-{self.key[1]}-{attempt}.book"
        self.upload(raw, name)
        self.point("after-upload")
        say("typed", keys=keys, code=code)
        self.finish(job, name, sha(raw), {"screenRowKey": seen.pop("code"), "screenReadback": seen})

    def finish(self, job, name, digest, evidence):
        """From a stored copy to Saved. A copy that an older machine checked comes in here too, and is checked again."""
        number, attempt = job["job"], job["attempt"]
        check = self.ask_checker(number, attempt, name, digest, evidence)
        if check is None:
            say("no check in time", state=self.ask("give_up", number, attempt, "unsure", "the checker did not answer")["state"])
            return
        if not check["ok"] and job["check"]:
            # The old machine's copy does not hold any more. Drop this try. The line gives the job out again, to be typed from the head.
            state = self.ask("report_failure", number, attempt, "machine", "the stored copy of the last try does not hold")["state"]
            say("copy dropped", why=check["result"].get("why"), state=state)
            return
        if not check["ok"]:
            say("refused", why=check["result"].get("why"))
            self.ask("give_up", number, attempt, "refused", "the file is not as asked")
            return
        draft = {"jobId": number, "place": "cloud", "parentRev": job["parentRev"], "sha": digest, "ms": 0, "notSeenOnScreen": [],
                 "reopenedSame": True, **evidence}
        call = (number, attempt, job["parentRev"], digest, json.dumps(draft))
        self.point("after-checker", publish=call)
        if KILL_AT == "after-publish" and self.first and not os.environ.get("TWO_STEPS"):
            self.publish_and_never_listen(call)
        self.ask("publish", *call)
        self.point("after-publish", publish=call)
        if os.environ.get("TWO_STEPS"):
            self.ask("second_step", *call)
        # The phone hears only what the database says after publish, never what this machine hopes.
        state = self.ask("read_head", number)["job"]["state"]
        with open(f"{PHONE}/{number}", "w") as f:
            f.write(state)
        self.point("after-reply", publish=call)
        say("done", job=number, state=state)

    def ask_checker(self, number, attempt, name, digest, evidence):
        ask = f"{number}-{self.key[1]}-{attempt}.json"
        with open(f"{ASKS}/.{ask}", "w") as f:
            json.dump({"job": number, "fence": self.key[1], "attempt": attempt, "object": name, "sha": digest, "evidence": evidence}, f)
        os.rename(f"{ASKS}/.{ask}", f"{ASKS}/{ask}")
        end = time.time() + CHECK_LIMIT
        while time.time() < end:
            if check := self.ask("read_head", number)["check"]:
                return check
            time.sleep(0.02)

    def publish_and_never_listen(self, call):
        """Send `publish` on a line of its own and stop before a single byte of the answer is read."""
        line = psycopg2.connect("", async_=1)
        while (want := line.poll()) != psycopg2.extensions.POLL_OK:
            select.select([line], [line] if want == psycopg2.extensions.POLL_WRITE else [], [])
        line.cursor().execute("select publish(%s,%s,%s,%s,%s,%s,%s,%s)", (*self.key, *call))
        while line.poll() == psycopg2.extensions.POLL_WRITE:
            pass
        self.point("after-publish", publish=call)

    # ---- the line ----
    def run(self):
        self.load()
        self.point("after-load")
        while job := self.ask("claim_next"):
            say("claimed", job=job["job"], attempt=job["attempt"], rev=job["parentRev"], check=bool(job["check"]))
            self.point("after-claim")
            try:
                if job["check"]:
                    self.finish(job, job["check"]["object"], job["check"]["sha"], job["check"]["evidence"])
                else:
                    self.type_job(job)
            except (NotInBox, RingFull, WrongMode, RuntimeError) as e:
                state = self.ask("report_failure", job["job"], job["attempt"], "job", str(e)[:200])["state"]
                say("failed", why=str(e)[:300], state=state)
                self.load()
            self.first = False
        say("line empty")
        self.old.stop()


def first_book():
    only_plain_files(PROGRAM)
    old = Sccv(PROGRAM, START, LETTERS, work=WORK)
    old.at_menu()
    time.sleep(0.5)
    old.stop()
    raw = pack({n: open(f"{WORK}/{n}", "rb").read() for n in os.listdir(WORK) if is_book(n)})
    with open(f"{STORE}/first.book", "xb") as f:
        f.write(raw)
    say("first book", sha=sha(raw))


if __name__ == "__main__":
    first_book() if "--base" in sys.argv else Machine().run()

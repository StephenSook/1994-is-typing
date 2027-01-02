"""Types one record with the driver of the cloud (crates/driver) into a fresh copy of the real old program, and looks for it in the file.

Every key comes from the driver. This only carries the screens to it and its keys into the closed container of the learner. When the
driver says CheckFiles, the files are frozen and the file check of the learner looks for the record. When it says Reopen, the program
starts again on exactly those files. `learn/ready.py` uses this. The typist is `learn/driver/typist.rs`, built inside that crate.

It does not run in CI, because the crate is not on this branch. It does not cover the machine of the cloud, its jobs, or its pictures."""
import argparse, json, os, pathlib, subprocess, time

import one
from learn import Brain, Learner, Out, Stuck, found

IDS = dict(id="0c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a02", deviceId="2e8c3fa0-5179-4ebd-8c83-4d9f70613c24", shopId="5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01")
LIMIT = 300  # seconds for one record


class Typist:
    def __init__(self, program, map, values, key):
        self.p = subprocess.Popen([program], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        job = dict(IDS, placeVersion=1, place="cloud", kind="add", formId=map["formId"], formVersion=map["version"], values=values)
        self.ready = self.ask(dict(map=map, job=job, rowKey=key))

    def ask(self, what):
        self.p.stdin.write(json.dumps(what) + "\n")
        self.p.stdin.flush()
        line = self.p.stdout.readline()
        if not line:
            raise Stuck("the driver ended without an answer")
        return json.loads(line)


class Machine:
    """One closed copy of the old program. The hands are those of the learner."""

    def __init__(self, k, folder, out):
        self.k, self.out, self.hands = k, out, one.Hands(folder, out, k.private)
        self.hands("start", lines=k.s.lines, letters=k.s.number, conf=k.s.conf)
        self.run, self.f = [], None

    def look(self):
        """What stands there now. None: pictures, which nobody reads."""
        f = self.hands("still", quiet=0.0, limit=0.04)
        if "picture" in f:
            return None
        self.f = f
        return f

    def send(self, do, press, whose=None, **more):
        """One key, and only on the screen that the driver saw. Says no when another screen stood there by then, and nothing went in. A key
        that the program did not take ends the run: nobody knows if it was lost, so it is not sent again."""
        got = self.hands(do, seen=self.f["whole"], **more)
        if not got.get("taken") and not got.get("moved"):
            raise Stuck("the program did not take the key")
        if got.get("taken"):
            self.run.append({"on": self.f, "press": press, "from": whose})
        return bool(got.get("taken"))

    def key(self, key, map, whose=None):
        """Says whether all of it went in. The driver gives a whole text at once and sees no screen in between. So before every later letter
        the place of the first one must still be open, show what went in so far, and nothing else may have changed. A place ends where this
        screen shows that it ends. Nobody knows that when its edges were not seen, so only one letter goes in there. When the map says
        another end, nothing goes in. `whose`: the box whose value the driver types. A key of the map and a text of the shop have none."""
        if "key" in key:
            return self.send("key", {"key": key["key"]}, name=key["key"])
        start, text, (row, col) = self.f, key["text"], self.f["cursor"]
        own = next((b["at"] for b in map["boxes"] if b["at"][0] == row and b["at"][1] <= col < b["at"][1] + b["at"][2]), None)
        at = self.k.brain("look", frame=start, table=self.k.s.table)["here"]
        if own and at and own != at:
            raise Stuck("a text stays out: the map and the screen do not agree where this box ends")
        if not at and len(text) > 1:
            raise Stuck("a text stays out: the edges of this place were not seen")
        for n, ch in enumerate(text):
            if n:
                self.open_still(at, start, text[:n], ch, hidden=not own)
            if not self.send("letter", {"typed": ch}, whose, byte=self.k.s.byte(ch)):
                if n:
                    raise Stuck("the screen changed between the letters of one text")
                return False
        return True

    def open_still(self, at, start, typed, ch, hidden):
        """The same rule as for the learner's own letters. `hidden`: outside of the form a password may show signs in place of letters."""
        end = time.monotonic() + 2
        while True:
            if self.look():
                no = self.k.brain("may", frame=self.f, table=self.k.s.table, press={"typed": ch}, text=dict(at=list(at), given=hidden, typed=[start, typed]))
                if not no:
                    return
                if time.monotonic() > end:
                    raise Stuck(f"the rest of a text stays out: {no['why']}")


def action(do):
    """What the driver does, for the lines at the terminal. A text has no words here: it can be a letter that only the shop knows."""
    if isinstance(do, str):
        return do
    return do["key"].get("key", "a text") if "key" in do else next(iter(do))


def find(k, map, values, m, name):
    """Our record in the files as they are now."""
    m.hands.keep(name)
    typed = {b["column"]: values[b["key"]] for b in map["boxes"] if values[b["key"]]}
    rows = k.brain("landed", before=k.s.home, after=str(m.out / name), table=k.s.table, file=map["file"], typed=typed)
    return [r for r in rows if r["alive"] == 1 and r["oldRowsSame"] and all(c in r["found"].get(c, []) for c in typed)]


def record(k, map, typist, values, out):
    """Gives back how it ended, the answer of the file check, and what `prove` needs. When a machine ran, the end looks at
    the files once more: after the record was found, a later key could still have changed them."""
    key = next((values[b["key"]] for b in map["boxes"] if b["column"] == map["keyColumn"]), None)
    t = Typist(typist, map, values, key)
    if t.ready != "ready":
        return dict(end=t.ready, file=None)
    m, start, file = Machine(k, k.s.home, out / "typed"), time.monotonic(), None
    row, col, n = map["boxes"][0]["at"]
    in_form = lambda f: f["cursor"][0] == row and col <= f["cursor"][1] < col + n

    def over(end, **more):
        if "verified" in end and not find(k, map, values, m, "end"):
            end = "the record was verified, and it is not in the files any more"
        return dict(end=end, file=file, **more)

    try:
        while time.monotonic() - start < LIMIT:
            f = m.look()
            if not f:
                continue
            ms = round((time.monotonic() - start) * 1000)
            got = t.ask(dict(rows=f["rows"], cells=f["cells"], colours=f["colours"], cursor=f["cursor"], ms=ms))
            do = got["do"]
            if do == "Wait":
                continue
            k.private.say(f"{ms:6d} ms  {action(do)}")
            if "key" in do:
                if not m.key(do["key"], map, do.get("box")):
                    t.ask("missed")  # another screen stood there by then, so it did not go in
            elif do == "CheckFiles":
                file = find(k, map, values, m, "after")
                k.private.say(f"in the file: {json.dumps([dict(row=r['row'], found=r['found']) for r in file], ensure_ascii=False)}")
                if not file:
                    return over("the record is not in the file")
                first = m
            elif do == "Reopen":
                after = m.out / "after"
                m.hands.close()
                m = Machine(k, str(after), out / "again")
            elif "verified" in do or "end" in do:
                if "verified" not in do:
                    return over(do)
                form = next(s["on"] for s in first.run if in_form(s["on"]))
                return over(do, raw=dict(after=str(first.out / "after"), asked=values, run=dict(steps=first.run, last=first.f), again=[dict(steps=m.run, last=m.f), form, str(m.out / "end")]))
        return over("the time is over")
    except Stuck as e:
        return over(str(e))  # also here the files are looked at
    finally:
        m.hands.close()


def prove(k, map, got):
    """The proof of the learner for a record that the driver verified."""
    raw = got.pop("raw", None)
    if raw:
        got["proof"] = k.brain("proof", map=map, before=k.s.home, **raw)
        k.private.say("the proof of the learner: " + json.dumps({n: got["proof"].get(n) for n in ("state", "openedAgain", "lookedUp", "undated", "notRead", "why")}, ensure_ascii=False))
    return got


def good(got):
    return isinstance(got["end"], dict) and "verified" in got["end"] and found(got["proof"])


def learner(a, map, work):
    """The hands and the file check, with a list of answers that is empty: nobody is asked here, and the driver decides about every key."""
    if a.layout:
        os.environ["LEARN_LAYOUTS"] = str(a.layout.resolve())
    given = dict(folder=a.folder.resolve(), out=work, work=work, id=map["programId"], answer=[], start=[], menu=[], show=[], quiet=0.6)
    return Learner(argparse.Namespace(**vars(a) | given), Out(Brain))

"""Types one record with the driver of the cloud (crates/driver) into a fresh copy of the real old program, and looks for it in the file.

    python3 -B learn/cloud.py <program folder> --run "PROGRAM.EXE" --letters 437 --map <map.json> --typist <program> --out <folder> --values <json>

Every key comes from the driver. This only carries the screens to it and its keys into the closed container of the learner. When the
driver says CheckFiles, the files are frozen and the file check of the learner looks for the record. When it says Reopen, the program
starts again on exactly those files. `--typist` is `learn/driver/typist.rs`, built inside that crate.

`cloud.json` in the folder keeps the whole record: the map by its hash, both commits, every key with its time, the screens of the form
when it opened, when the save key went in and after the new start, and the proof.

It does not run in CI, because the crate is not on this branch. It does not cover the machine of the cloud, its jobs, or its pictures."""
import argparse, hashlib, json, os, pathlib, subprocess, sys, tempfile, time

import one
from learn import Brain, Learner, Out, Stuck, Words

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
        f = self.hands("still", quiet=0.0, limit=0.04)
        if "picture" in f:
            return None
        self.f = f
        return f

    def send(self, do, press, **more):
        for _ in range(50):
            f = self.look()
            if f and self.hands(do, seen=f["whole"], **more).get("taken"):
                self.run.append({"on": f, "press": press, "from": None})
                return
        raise Stuck("the program did not take a key of the driver")

    def key(self, key):
        if "key" in key:
            return self.send("key", {"key": key["key"]}, name=key["key"])
        for ch in key["text"]:
            self.send("letter", {"typed": ch}, byte=self.k.s.byte(ch))


def lines(k, f):
    return [x.rstrip() for x in k.brain("look", frame=f, table=k.s.table)["lines"]]


def record(k, map, typist, values, out):
    """Gives back how it ended, the answer of the file check, and the last screen."""
    key = next((values[b["key"]] for b in map["boxes"] if b["column"] == map["keyColumn"]), None)
    t = Typist(typist, map, values, key)
    if t.ready != "ready":
        return dict(end=t.ready, file=None)
    m, start, file, said = Machine(k, k.s.home, out / "typed"), time.monotonic(), None, []
    (row, col, n), shots = map["boxes"][0]["at"], {}
    in_form = lambda f: f["cursor"][0] == row and col <= f["cursor"][1] < col + n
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
            said.append([ms, do])
            k.private.say(f"{ms:6d} ms  {json.dumps(do, ensure_ascii=False)}")
            if "key" in do:
                if in_form(f) and not file:
                    shots.setdefault("opened", lines(k, f))
                shots["before"] = lines(k, f)
                m.key(do["key"])
            elif do == "StartChecking":
                shots["saving"] = shots["before"]
            elif do == "CheckFiles":
                m.hands.keep("after")
                typed = {b["column"]: values[b["key"]] for b in map["boxes"] if values[b["key"]]}
                rows = k.brain("landed", before=k.s.home, after=str(m.out / "after"), table=k.s.table, file=map["file"], typed=typed)["landed"]
                file = [r for r in rows if r["alive"] == 1 and r["oldRowsSame"] and all(c in r["found"].get(c, []) for c in typed)]
                k.private.say(f"in the file: {json.dumps([dict(row=r['row'], found=r['found']) for r in file], ensure_ascii=False)}")
                if not file:
                    return dict(end="the record is not in the file", file=rows, said=said, screen=lines(k, f))
                first = m
            elif do == "Reopen":
                after = m.out / "after"
                m.hands.close()
                m = Machine(k, str(after), out / "again")
            elif "verified" in do or "end" in do:
                proof = None
                if "verified" in do:
                    form = next(s["on"] for s in first.run if in_form(s["on"]))
                    proof = k.brain("proof", map=map, before=k.s.home, after=str(first.out / "after"), asked=values, run=dict(steps=first.run, last=first.f), again=[dict(steps=m.run, last=m.f), form], bad=None)
                    k.private.say("the proof of the learner: " + json.dumps({n: proof.get(n) for n in ("state", "openedAgain", "undated", "notRead", "why")}, ensure_ascii=False))
                shots.pop("before", None)
                return dict(end=do, file=file, proof=proof, said=said, screens=shots, screen=lines(k, f))
        return dict(end="the time is over", file=file, said=said, screen=lines(k, m.f) if m.f else [])
    finally:
        m.hands.close()


def ours():
    """Our own commit, and whether the code was changed since."""
    git = lambda *a: subprocess.run(["git", *a], cwd=pathlib.Path(__file__).parent, capture_output=True, text=True).stdout.strip()
    return dict(commit=git("rev-parse", "HEAD"), changed=bool(git("status", "--porcelain", "--", ".", "../crates")))


def main():
    p = Words(description=__doc__.split("\n")[0])
    p.add_argument("folder", type=pathlib.Path)
    for name in ("--run", "--typist"):
        p.add_argument(name, required=True)
    p.add_argument("--letters", type=int, default=437)
    p.add_argument("--conf", nargs="*", default=[])
    p.add_argument("--layout", type=pathlib.Path)
    p.add_argument("--driver", help="the commit of crates/driver that the typist was built from")
    for name in ("--map", "--out", "--values"):
        p.add_argument(name, type=pathlib.Path, required=True)
    a = p.parse_args()
    if a.layout:
        os.environ["LEARN_LAYOUTS"] = str(a.layout.resolve())
    a.out = a.out.resolve()
    a.out.mkdir(mode=0o700)
    map, work = json.loads(a.map.read_text("utf8")), pathlib.Path(tempfile.mkdtemp(prefix="cloud-", dir=a.out)).resolve()
    given = argparse.Namespace(**vars(a) | dict(folder=a.folder.resolve(), work=work, id=map["programId"], answer=[], start=[], menu=[], show=[], quiet=0.6, wait=0))
    k = Learner(given, Out(Brain))
    values = json.loads(a.values.read_text("utf8"))
    got = record(k, map, a.typist, values, work)
    k.private.write(a.out / "cloud.json", dict(got, values=values, map=hashlib.sha256(a.map.read_bytes()).hexdigest(), driver=a.driver, learner=ours()))
    k.private.say("\n".join(["", *got.get("screen", []), "", f"end: {json.dumps(got['end'], ensure_ascii=False)}"]))
    good = "verified" in got["end"] and got["proof"]["state"] != "notSaved" and got["proof"]["openedAgain"]
    sys.exit(0 if good else 3)


if __name__ == "__main__":
    main()

"""Writes docs/results/finder.json from the private reports of the learner. It counts, and it judges nothing.

    python3 -B learn/results.py <runs.json> [--after <finder.json>]

With --after the runs come behind the ones that this older result file lists, and the old lines stay as they are. So nobody has to keep
or read the private reports of runs that are counted already.


runs.json lists every run in its order, also the ones that broke: {program, folder or null, changed, why, commit, round}. `round` stands
only at the runs of a full round, where nothing changed between the runs. `why` is written by
a person who read the private report, because the words of a report stay private. Only numbers are taken from it here.
Maps go to docs/results/learned only through `share.py`. The comparison with the maps corrected by hand is made here, after
all learning is done.
"""
import json, pathlib, subprocess, sys

from compare import compare
from learn import FATES
from out import PLAIN

REPO = pathlib.Path(__file__).resolve().parents[1]
PRODUCT, MADE_ON, SEALED = ["sccv", "alankar", "camera3", "dhpos"], ["sccv", "alankar", "camera3"], ["signa"]
PRACTICE = {"chessclub": "it was the blind test once, and then the learner was repaired while we looked at it", "own-club": "our own small program, made to repeat the faults of that test",
            "own-boats": "our second small program, with ordinary things that a careful typing gate can take for a danger"}


def load(p):
    return json.loads(p.read_text("utf8")) if p.exists() else None


KINDS = {"the box": "a box", "the save key": "a key", "a question": "a question", "the letter table": "the letters", "the way to a record": "a way through the menus", "keys that need": "keys that need a yes"}


def kind_of(about):
    """What a question is about, in our own words. The text of the report never goes on."""
    return next((kind for start, kind in KINDS.items() if about.startswith(start)), "something else")


def numbers(run):
    r = load(pathlib.Path(run["folder"]) / "report.json") if run["folder"] else None
    if r is None:
        return dict(published=False, why=run["why"], saved="0 of 5, not reached", unseen="0 of 5, not reached")
    count = lambda part: f"{sum(t["state"] != "notSaved" and t["openedAgain"] for t in r['tries'] if t['part'] == part)} of 5" if r["tries"] else "0 of 5, not reached"
    bad = [t for t in r["tries"] if t["part"] == "bad"]
    u, g = r["understood"], r["given"]
    cloud = load(pathlib.Path(run["folder"]) / "cloud.json")
    cloud = cloud if cloud and cloud["map"] == r["shas"]["map"] else dict(usable=False, driver=None, why="nobody tried it")
    return dict(published=r["published"], why=run["why"], saved=count("test"), unseen=count("unseen"), badRecord=FATES[bad[0]["fate"]] if bad else None, badFate=bad[0]["fate"] if bad else None, longestGapMs=r.get("longestGapMs"),
                dateNotProven=sorted({f for t in r["tries"] for f in t["undated"]}), notRead=sorted({f for t in r["tries"] for f in t["notRead"]}),
                boxes=dict(found=len(r["boxes"]), withColumn=sum(bool(b["column"]) for b in r["boxes"]), leftAlone=len(r["leftAlone"])),
                understood=u and dict(bytes=u["bytes"], of=u["of"], unknown=[[x["at"], x["len"]] for x in u["unknown"]]), copies=r["copies"], seconds=r["seconds"], cloudDriver=dict(usable=cloud["usable"], commit=cloud["driver"], why=cloud["why"]) if r["published"] else None,
                looks=g["allowed"].get("looks", 0), keysDecided=g["allowed"].get("keys", 0), keysFromAnEarlierRun=g["allowed"].get("keysGiven", 0), asks=r["ask"] and kind_of(r["ask"]["about"]),
                givenByPerson=dict(keysToTheForm=len(g["start"]) + len(g["menu"]), keysToShowARecord=len(g["show"]), answers=len(g["answers"]), keysAllowedOnOneScreen=g["allowed"]["yes"], keysRefusedOnOneScreen=g["allowed"]["no"], names=g["names"], layout=g.get("layout", False), texts=len(g.get("texts", []))),
                answerFilesStaged=r["staged"]["answerFiles"])


def share(folder, name):
    """Asks the share step. Its words name fields only, so they can stand here."""
    r = subprocess.run([sys.executable, "-B", str(REPO / "learn/share.py"), str(folder), "--to", str(REPO / "docs/results/learned" / name)], capture_output=True, text=True)
    fields = [x for x in r.stdout.splitlines() if x.startswith("/")]
    return dict(shared=r.returncode == 0, fieldsNotProven=fields)


def against(done, hand, shared):
    """A map that may not go out shows here only where it differs, not what stands there."""
    got = compare(done, hand)
    if not shared:
        got["list"] = [{k: v for k, v in d.items() if k != "learner"} for d in got["list"]]
        got["boxes"]["onlyLearner"] = len(got["boxes"]["onlyLearner"])
    return got


def again(mine):
    """How often it passed when nothing changed: one line for each commit that whole rounds ran on, and the first line stays."""
    got = {}
    for r in mine:
        if r.get("round"):
            got.setdefault(r["commit"], []).append(numbers(r)["published"])
    return [dict(commit=c, passed=f"{sum(p)} of {len(p)}") for c, p in got.items()]


OLDER = "not saved, and this older report does not say who refused it"


def before(name, old):
    """What an older result file says about a program. Its reports kept no proof of a refusal, so the word goes."""
    found = next((p for k in ("product", "evaluation", "practice") for p in (old or {}).get(k, []) if p["program"] == name and p.get("runs")), None)
    if found:
        for k in ("firstTry", "firstRunThatEnded", "final"):
            if found[k].get("badRecord") == "refused or flagged":
                found[k]["badRecord"] = OLDER
    return found


def program(name, runs, old=None):
    old = before(name, old)
    mine = [r for r in runs if r["program"] == name]
    if not mine and old:
        return {k: v for k, v in old.items() if k != "role"}
    if not mine:
        return dict(program=name, published=False, why="never run")
    last = pathlib.Path(mine[-1]["folder"] or "none")
    done, hand = load(last / "map.json"), load(REPO / "programs" / name / "map.json")
    out = share(last, name) if done and hand and numbers(mine[-1])["published"] else dict(shared=False, fieldsNotProven=[])
    # The untouched first try is the very first run, also when it broke on a fault of our own. Beside it stands the first run that came to an end.
    whole = next((r for r in mine if r["folder"]), mine[0])
    first = (old["firstTry"], old["firstRunThatEnded"]) if old else (numbers(mine[0]), numbers(whole))
    lines = old["runs"] if old else []
    lines = lines + [dict(run=n, changed=r["changed"], commit=r.get("commit"), **{k: numbers(r)[k] for k in ("published", "saved", "unseen", "why")}) for n, r in enumerate(mine, len(lines) + 1)]
    return dict(program=name, published=numbers(mine[-1])["published"], again=(old["again"] if old else []) + again(mine), firstTry=first[0], firstRunThatEnded=first[1], final=numbers(mine[-1]), runs=lines,
                share=out, againstHand=against(done, hand, out["shared"]) if done and hand else dict(why="no map was learned" if hand else "nobody made a map by hand"))


def can_type(cloud):
    """Older lines hold a word here, from a rule that only read the map. Only records that the driver typed count."""
    return isinstance(cloud, dict) and cloud["usable"]


def main():
    runs = json.loads(pathlib.Path(sys.argv[1]).read_text("utf8"))
    old = json.loads(pathlib.Path(sys.argv[3]).read_text("utf8")) if sys.argv[2:3] == ["--after"] else None
    lists = dict(product=[program(p, runs, old) for p in PRODUCT], evaluation=[dict(program(p, runs, old), role="the script was made on this one" if p in MADE_ON else "sealed until the blind test of spike 2d") for p in MADE_ON + SEALED])
    good = lambda some: f"{sum(p['published'] for p in some)} of {len(some)}"
    usable = lambda some: f"{sum(p['published'] and can_type(p['final'].get('cloudDriver')) for p in some)} of {len(some)}"
    out = dict(published={k: good(v) for k, v in lists.items()}, usableWithTheCloudDriver={k: usable(v) for k, v in lists.items()}, notPublished={k: [dict(program=p["program"], why=p["final"]["why"]) for p in v if not p["published"]] for k, v in lists.items()},
               answerKey="The learner gets a copy of files/ and book/ only. Files called map, form, corrections, found or manifest are taken out of the copy, and the process ends when it opens one of them under programs/. The comparison below was made by another script after the last run. The person who wrote the learner had read the maps.",
               **lists, practice=[dict(program(p, runs, old), role=role) for p, role in PRACTICE.items() if before(p, old) or any(r["program"] == p for r in runs)])
    to = REPO / "docs/results/finder.json"
    to.parent.mkdir(parents=True, exist_ok=True)
    PLAIN.write(to, out)
    PLAIN.say(json.dumps(out["published"]), json.dumps(out["notPublished"], ensure_ascii=False)[:1500])


if __name__ == "__main__":
    main()

"""Can the typist of the cloud use a map that the learner made? Only its real driver can tell. So it types two records with this map, each
into a fresh copy: one that sorts first and one that sorts last. Both have to be in the files, and both have to be found again after a restart.

    python3 -B learn/ready.py <program folder> --result <folder of the learner> --typist <program> --driver <its commit>

The result goes into cloud.json beside the map and into page.md. The driver is `crates/driver` at the commit that `--driver` names, with
`learn/driver/typist.rs` built inside. It does not run in CI, because that crate is not on this branch.
"""
import json, pathlib, re, sys, tempfile

import cloud
from out import PLAIN
from learn import PRIVATE, Stuck, Words, digest, page


def edges(k, map, report, records):
    """Two records like the proven ones. Every free text begins with AA or with ZZ. A number that names the record is the smallest or the
    largest one that nobody has. What a box allows is not changed: its choices, its pattern, and its words from the book."""
    boxes = {b["key"]: b for b in report["boxes"]}
    names = {b["column"]: b["key"] for b in map["boxes"]}
    free = lambda b: b["kind"] == "text" and not any(b.get(x) for x in ("choices", "pool", "further", "mask")) and b["whose"] == "ours"
    got = []
    shop = {}
    for key, b in records["borrowed"].items():
        shop[key] = k.brain("borrow", folder=k.s.home, table=k.s.table, label=b["label"], slots=b["slots"])["values"][b["how"]]
        k.private.hold(shop[key])
    for first, values in zip((True, False), records["records"]):
        values = {n: ("AA" if first else "ZZ") + v[2:] if free(boxes[n]) and len(v) > 4 else v for n, v in values.items()} | shop
        key = names.get(map["keyColumn"])
        if key and boxes[key]["kind"] in ("digits", "number") and not any(boxes[key].get(x) for x in ("choices", "pool", "mask")):
            top = 10 ** len(values[key])
            taken = lambda n: k.brain("taken", folder=k.s.home, table=k.s.table, value=str(n))["taken"]
            values[key] = str(next(n for n in (range(1, top) if first else range(top - 1, 0, -1)) if not taken(n)))
        got.append(("first" if first else "last", values))
    return got


def reason(got):
    """The words of the driver, when it gave some."""
    end = got["end"]
    return end if isinstance(end, str) else str(end.get("refused") or end.get("end") or "its record was not proven")


def main():
    p = Words(description=__doc__.split("\n")[0])
    p.add_argument("folder", type=pathlib.Path)
    p.add_argument("--result", type=pathlib.Path, required=True)
    p.add_argument("--typist", required=True)
    p.add_argument("--driver", required=True, help="the commit of crates/driver that the typist was built from")
    p.add_argument("--layout", type=pathlib.Path)
    a = p.parse_args()
    read = lambda name: json.loads((a.result / name).read_text("utf8"))
    report, map, form, records = read("report.json"), read("map.json"), read("form.json"), read("records.json")
    if not report["published"] or len({digest(map), report["shas"]["map"], records["map"]}) > 1:
        PLAIN.stop("there is no published map in this folder")
    a.run, a.letters, a.conf = (report["given"][x] for x in ("run", "letters", "conf"))
    if words := sorted({w for w in re.findall(r"[{][a-z0-9-]+[}]", json.dumps({n: map[n] for n in ("startKeys", "pathKeys", "endKeys", "leaveKeys", "openRow")}))}):
        PLAIN.stop(f"this map needs a text from a person before it can be tried: {', '.join(words)}")
    tries, work = [], pathlib.Path(tempfile.mkdtemp(prefix="ready-")).resolve()
    k = cloud.learner(a, map, work)
    for sorts, values in edges(k, map, report, records):
        (work / sorts).mkdir()
        try:
            got = cloud.record(k, map, a.typist, values, work / sorts)
        except Stuck as e:
            got = dict(end=str(e), file=None)
        tries.append(dict(sorts=sorts, saved=bool(got["file"]), found=cloud.good(got), why=None if cloud.good(got) else reason(got)))
        k.private.say(f"the record that sorts {sorts}: {'saved and found again' if cloud.good(got) else tries[-1]['why']}")
    why = "; ".join(f"the record that sorts {t['sorts']}: {t['why']}" for t in tries if t["why"]) or None
    said = k.private.clean(dict(private=PRIVATE, usable=not why, why=why, records=tries, driver=a.driver, learner=cloud.ours(), map=digest(map)))
    k.private.write(a.result / "cloud.json", said)
    k.private.write(a.result / "page.md", page(report, form, said))
    sys.exit(0 if not why else 3)


if __name__ == "__main__":
    main()

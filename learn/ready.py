"""Can the typist of the cloud use a map that the learner made? Only its real driver can tell. So it types two records with this map, each
into a fresh copy: one with names early in the alphabet and one with late ones. Both have to be in the files, and both have to be found again
after a restart. Where they stand in the program's own order is not looked at.

    python3 -B learn/ready.py <program folder> --result <folder of the learner> --typist <program> --driver <its commit>

The result goes into cloud.json beside the map and into page.md. The driver is `crates/driver` at the commit that `--driver` names, with
`learn/driver/typist.rs` built inside. It does not run in CI, because that crate is not on this branch.
"""
import json, pathlib, re, sys, tempfile

import cloud
from out import PLAIN
from learn import PRIVATE, Stuck, Words, at_the_end, digest, page


def edges(k, map, report, records):
    """Two records like the proven ones, with an early and a late name, like AARON and ZETA. A number that names the record is a small or a
    large one that nobody has."""
    boxes = {b["key"]: b for b in report["boxes"]}
    names = {b["column"]: b["key"] for b in map["boxes"]}
    shop = {}
    for key, b in records["borrowed"].items():
        shop[key] = k.brain("borrow", folder=k.s.home, table=k.s.table, label=b["label"], slots=b["slots"])["values"][b["how"]]
        k.private.hold(shop[key])
    got = []
    for name, values in zip(("early", "late"), records["records"]):
        values = at_the_end(values, report["boxes"], dict(early="AA", late="ZZ")[name]) | shop
        key = names.get(map["keyColumn"])
        if key and boxes[key]["kind"] in ("digits", "number") and not any(boxes[key].get(x) for x in ("choices", "pool", "mask")):
            top = 10 ** len(values[key])
            taken = lambda n: k.brain("taken", folder=k.s.home, table=k.s.table, value=str(n))["taken"]
            values[key] = str(next(n for n in (range(1, top) if name == "early" else range(top - 1, 0, -1)) if not taken(n)))
        got.append((name, values))
    return got


def verdict(tries):
    """Why the map is not usable, or None. `tries`: the name of each record, its values, and what became of it."""
    values = [v for _, v, _ in tries]
    if len(tries) != 2 or values[0] == values[1]:
        return "there are no two different records to try"
    begins = [{v[:2] for v in one.values()} for one in values]
    if "AA" not in begins[0] or "ZZ" not in begins[1]:
        return "this form has no free text that can begin early or late in the alphabet"
    return "; ".join(f"the record with the {name} name: {reason(got)}" for name, _, got in tries if not cloud.good(got)) or None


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
    for name, values in edges(k, map, report, records):
        (work / name).mkdir()
        try:
            got = cloud.record(k, map, a.typist, values, work / name)
        except Stuck as e:
            got = dict(end=str(e), file=None)
        tries.append((name, values, got))
    gots = [got for _, _, got in tries]
    raws = [dict(got) for got in gots]
    for n, got in enumerate(gots):
        cloud.prove(k, map, got, raws[1 - n] if len(raws) == 2 else None)
    why, good = verdict(tries), cloud.good
    k.private.say(f"two records, one name early and one late in the alphabet: {why or 'both saved and found again'}")
    lines = [dict(name=name, saved=bool(got["file"]), found=good(got), why=None if good(got) else reason(got)) for name, _, got in tries]
    said = k.private.clean(dict(private=PRIVATE, usable=not why, why=why, records=lines, driver=a.driver, learner=cloud.ours(), map=digest(map)))
    k.private.write(a.result / "cloud.json", said)
    k.private.write(a.result / "page.md", page(report, form, said))
    sys.exit(0 if not why else 3)


if __name__ == "__main__":
    main()

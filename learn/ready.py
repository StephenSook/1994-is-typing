"""Can the typist of the cloud use a map that the learner made? Only its real driver can tell. So it types two records with this map, each
into a fresh copy. One box for a free text is picked before that: in one record it begins with AA, in the other with ZZ. Both records have to
be in the files, and both have to be found again after a restart. Where they stand in the program's own order is not looked at.

    python3 -B learn/ready.py <program folder> --result <folder of the learner> --typist <program> --driver <its commit>

A map can leave a place open for a text of the shop, like {show-8}. Then this asks for the text, uses it in memory only, and the result says so.
The result goes into cloud.json beside the map and into page.md. The driver is `crates/driver` at the commit that `--driver` names, with
`learn/driver/typist.rs` built inside. It does not run in CI, because that crate is not on this branch.
"""
import json, pathlib, re, sys, tempfile

import ask, cloud
from out import PLAIN
from learn import PRIVATE, Stuck, Words, digest, page


def free_text(boxes, column=None):
    """The box that names the record, when it takes any text and has room for it. Else the first box that does, or None."""
    return next((b["key"] for b in sorted(boxes, key=lambda b: b.get("column") != column) if b["kind"] == "text" and b["whose"] == "ours" and b["at"][2] > 4 and not any(b.get(x) for x in ("choices", "pool", "further", "mask"))), None)


def edges(k, box, records):
    """Two of the proven records, with AA and ZZ at the start of this one box."""
    shop = {}
    for key, b in records["borrowed"].items():
        shop[key] = k.brain("borrow", folder=k.s.home, table=k.s.table, label=b["label"], slots=b["slots"])[b["how"]]
        k.private.hold(shop[key])
    return [(name, values | shop | {box: letters + values[box][2:]}) for (name, letters), values in zip((("AA", "AA"), ("ZZ", "ZZ")), records["records"])]


def reason(got):
    """The words of the driver, when it gave some."""
    end = got["end"]
    return end if isinstance(end, str) else str(end.get("refused") or end.get("end") or "its record was not proven")


def given(k, map):
    """The map with the texts of a person in the places that it leaves open, and the names of these places."""
    text = json.dumps(map)
    names = sorted(set(re.findall(r"\{((?:start|menu|show)-\d+)\}", text)))
    for name in names:
        said = ask.secret(name)
        k.private.hold(said)
        text = text.replace(f"{{{name}}}", json.dumps(said)[1:-1])
    return json.loads(text), names


def main():
    p = Words(description=__doc__.split("\n")[0])
    p.add_argument("folder", type=pathlib.Path)
    p.add_argument("--result", type=pathlib.Path, required=True)
    p.add_argument("--typist", required=True)
    p.add_argument("--driver", required=True, help="the commit of crates/driver that the typist was built from")
    p.add_argument("--layout", type=pathlib.Path)
    a = p.parse_args()
    read = lambda name: json.loads((a.result / name).read_text("utf8"))
    report, learned, form, records = read("report.json"), read("map.json"), read("form.json"), read("records.json")
    if not report["published"] or len({digest(learned), report["shas"]["map"], records["map"]}) > 1:
        PLAIN.stop("there is no published map in this folder")
    a.run, a.letters, a.conf = (report["given"][x] for x in ("run", "letters", "conf"))
    work, tries, names = pathlib.Path(tempfile.mkdtemp(prefix="ready-")).resolve(), [], []
    k, box = cloud.learner(a, learned, work), free_text(report["boxes"], learned.get("keyColumn"))
    if box:
        try:
            map, names = given(k, learned)
        except ask.BadAnswer as e:
            k.private.stop(e)
        for name, values in edges(k, box, records):
            (work / name).mkdir()
            try:
                got = cloud.record(k, map, a.typist, values, work / name)
            except Stuck as e:
                got = dict(end=str(e), file=None)
            tries.append((name, cloud.prove(k, map, got)))
    lines = [dict(begins=name, saved=bool(got["file"]), found=cloud.good(got), why=None if cloud.good(got) else reason(got)) for name, got in tries]
    why = "; ".join(f"the record with {x['begins']}: {x['why']}" for x in lines if not x["found"]) if box else "not proven: this form has no box for a free text"
    k.private.say(f"two records, the box {box} once with AA and once with ZZ: {why or 'both saved and found again'}")
    said = k.private.clean(dict(private=PRIVATE, usable=not why, why=why, box=box, given=names, records=lines, driver=a.driver, learner=cloud.ours(), map=digest(learned)))
    k.private.write(a.result / "cloud.json", said)
    k.private.write(a.result / "page.md", page(report, form, said))
    sys.exit(0 if not why else 3)


if __name__ == "__main__":
    main()

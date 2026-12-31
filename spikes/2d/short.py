"""A short table of one run: what the script said, and what the second look says. short.py <folder before> <run folder>..."""
import json, pathlib, sys

import look

before = pathlib.Path(sys.argv[1])
for run in map(pathlib.Path, sys.argv[2:]):
    lines = [x for x in (run / "log.txt").read_text(encoding="utf8").splitlines() if "{" in x]
    good = 0
    for line in lines:
        said, r = line.split(" ", 1)[0], json.loads(line[line.index("{"):])
        asked = r["save"] if r.get("save") else ["none"]
        folders = [f for f in run.glob("copy-*") if f.name == "-".join(["copy", r["add"], *r["save"]])] if not r.get("asked") else [run / r["asked"]]
        seen = [x for f in folders for x in look.compare(before, f / "after")]
        landed = [x for x in seen if x.get("landed")]
        good += bool(landed)
        new = landed or [x for x in seen if any(x.get("numbers_in_new_rows") or [])]
        rows = "; ".join(f"{x['file']} {x['rows'][0]} to {x['rows'][1]}, alive {x['new_rows_live']}, numbers {[len(n) for n in x['numbers_in_new_rows']]}" for x in new)
        print(f"{run.name:9} {'+'.join(asked):8} said {said:6} landed {'YES' if landed else 'no ':3} {r.get('t', 0):4.0f} s  {len(r.get('boxes') or []) or r.get('filled', 0)} boxes  {rows or r.get('err') or r.get('skipped') or ''}  {str((r.get('trace') or [''])[-2:])[:150]}")
    print(f"{run.name}: landed in {good} of {len(lines)} copies")

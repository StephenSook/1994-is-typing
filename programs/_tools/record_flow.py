"""Record one whole real save as the machine would tell it to a page. record_flow.py <out file>

A customer goes into S.C.C.V. by its map. While the typist works, a second reader looks at the old screen about 50 times a
second and keeps every picture that differs from the one before. Then the files before and after are compared byte by byte.
Screens, boxes, bytes, row counts and times come from that run. Ids, revision numbers and the counters are made here.
"""
import base64, json, os, shutil, sys, threading, time

sys.path[:0] = ["/s/2a", os.path.dirname(os.path.abspath(__file__))]
import dbf
from old import WrongMode
from run_map import Typist, sample

OUT = sys.argv[1]
FILE, BOOK = "CVBCLIEN.DBF", "/tmp/book"
SHOP, JOB = "5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01", "0c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a02"  # the ids of the other examples
b64 = lambda b: base64.b64encode(b).decode()


class Eye(threading.Thread):
    """Reads the screen all the time and keeps each new picture with its moment."""

    def __init__(self, p):
        super().__init__(daemon=True)
        self.p, self.seen, self.go = p, [], True

    def run(self):
        last = None
        while self.go:
            try:
                f = self.p.frame()
            except (WrongMode, OSError):
                continue
            now = (f["cells"], f["colours"], tuple(f["cursor"]))
            if now != last:
                last = now
                self.seen.append((time.time(), f))
            time.sleep(0.012)


def screens(seen):
    """Whole picture first, and again when more than half of it is new. Else only the lines that changed."""
    out, last = [], None
    for n, (at, f) in enumerate(seen, 1):
        line = lambda x, k, r: x[k][r * 80 : r * 80 + 80]
        rows = [r for r in range(f["rows"]) if last is None or any(line(f, k, r) != line(last, k, r) for k in ("cells", "colours"))]
        if last is None or len(rows) > f["rows"] // 2:
            out.append((at, {"t": "screen", "full": True, "frame": n, "rows": f["rows"], "cols": 80, "cells": b64(f["cells"]), "colours": b64(f["colours"]), "cursor": list(f["cursor"]), "table": "cp860"}))
        else:
            changed = [{"row": r, "cells": b64(line(f, "cells", r)), "colours": b64(line(f, "colours", r))} for r in rows]
            out.append((at, {"t": "screen", "full": False, "frame": n, "baseFrame": n - 1, "changed": changed, "cursor": list(f["cursor"])}))
        last = f
    return out


def runs(a, b):
    """Where the bytes of a file differ. Changes less than 8 bytes apart are told as one."""
    out = []
    for i in range(len(b)):
        if i >= len(a) or a[i] != b[i]:
            if out and i - out[-1][1] < 8:
                out[-1][1] = i + 1
            else:
                out.append([i, i + 1])
    return [(x, b[x:y]) for x, y in out]


def read(folder, name):
    with open(f"{folder}/{name}", "rb") as f:
        return f.read()


for part in ("files", "book"):
    shutil.copytree(f"/m/sccv/{part}", BOOK, dirs_exist_ok=True)
values = sample("sccv")
told = []  # (moment, event)
tell = lambda **e: told.append((time.time(), e))
job = lambda state, version, head, **more: tell(t="job", id=JOB, kind="add", state=state, stateVersion=version, headRev=head, **more)
typist = Typist("/m/sccv", BOOK, on=lambda what, *x: tell(t="box", jobId=JOB, key=x[0], phase=x[1]) if what == "box" else None)
typist.gap = 0.03
assert typist.p.wait_for("Clientes", 15), "no main menu"
typist.still()
first = typist.p.frame()
began = time.time()
tell(t="snapshot", headRev=1, eventNo=1, power="on", paused=False, jobs=[])
told.append((time.time(), "first screen"))
tell(t="keyboard", holder="driver", mine=False)
job("waiting", 1, 1, queuePosition=0)
eye = Eye(typist.p)
eye.start()
time.sleep(0.4)
t0 = time.time()
job("typing", 2, 1)
typist.open_form()
typist.fill(values)
typist.save()
job("checking", 3, 1)
typist.open_row(values["code"])
shown = {b["key"]: typist.lines()[b["at"][0]].ljust(80)[b["at"][1] : b["at"][1] + b["at"][2]].strip() for b in typist.map["boxes"]}
again = typist.read_all()
typist.p.press("Esc", wait=0.6)
time.sleep(0.3)
eye.go = False
eye.join()
after = {n: read(typist.p.work, n) for n in os.listdir(typist.p.work)}
before = {n: read(BOOK, n) for n in os.listdir(BOOK)}
changed = sorted(n for n in after if after[n] != before.get(n))
for name in sorted(changed, key=lambda n: n != FILE):
    for at, raw in runs(before.get(name, b""), after[name]):
        tell(t="bytes", file=name, at=at, hex=raw.hex())
old_rows, new_rows = (dbf.rows(x) for x in (before[FILE], after[FILE]))
deleted, row = new_rows[-1]
assert not deleted
found = {}
for b in typist.map["boxes"]:
    raw = row[b["column"]].decode("cp860").strip()
    if b["column"] == "NASCLI":  # stored as 19620605, asked as 05/06/62
        raw = f"{raw[6:8]}/{raw[4:6]}/{raw[2:4]}"
    mask = b.get("mask") or ""
    if len(raw) == len(mask) and all(m in "9AX" or m == c for m, c in zip(mask, raw)):  # this column keeps the printed marks
        raw = "".join(c for m, c in zip(mask, raw) if m in "9AX") if b["column"] != "NASCLI" else raw
    found[b["key"]] = raw
typist.p.stop()
assert again == values, (again, values)
assert found == values, (found, values)
assert old_rows == new_rows[:-1], "an old row changed"
sent = {b["key"] for b in typist.map["boxes"] if b["column"] != typist.map["keyColumn"]}  # the number of the record is not sent
receipt = {"jobId": JOB, "place": "cloud", "kind": "add", "rev": 2, "device": "yard", "file": FILE, "rowsBefore": len(old_rows), "rowsAfter": len(new_rows),
           "ms": int((time.time() - t0) * 1000), "fields": [{"key": k, **({"asked": values[k]} if k in sent else {}), "shown": shown[k], "found": found[k]} for k in found], "hidden": False}
job("saved", 4, 2, receipt=receipt)

pictures = screens([(began, first)] + [s for s in eye.seen if s[1]["cells"] != first["cells"] or s[0] > t0])
told = [(at, pictures[0][1] if e == "first screen" else e) for at, e in told]
told += pictures[1:]
told.sort(key=lambda x: x[0])
events = [{"shopId": SHOP, "fence": 1, "seq": n, **e} for n, (_, e) in enumerate(told, 1)]
json.dump({"events": events, "ms": [int((at - began) * 1000) for at, _ in told], "changed": changed, "pictures": len(pictures)}, open(OUT, "w"), ensure_ascii=False)
print(len(events), "events,", len(pictures), "pictures,", sum(1 for e in events if e.get("full")), "whole ones, files changed", changed, "receipt", json.dumps(receipt, ensure_ascii=False))

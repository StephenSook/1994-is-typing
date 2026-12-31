"""Five records that together cover what matters in one language. five.py <id> <out folder>

The lists were written down in docs/spikes/w5.md before the first run. Each record is one whole job on the clean book of
this repo: typed by the map, left, opened again and read back. The files before and after go to <out folder> as
<id>-1.json to <id>-5.json, in the form of crates/check/tests/saves. There the real checker decides. Runs in the container.
"""
import hashlib, json, os, sys, time

sys.path[:0] = ["/s/2a", os.path.dirname(os.path.abspath(__file__))]
import dbf
from run_map import Stop, Typist
from shops import whole

RECORDS = {
    "fluxo": [
        {"number": "1001", "account": "SAMPLE POUPANÇA SÃO JOÃO", "agency": "101", "opening": "1234,56", "now": "987,65", "since": "05/06/2027"},
        {"number": "1002", "account": "SAMPLE CRÉDITO CONSTRUÇÕES", "agency": "102", "opening": "0,00", "now": "0,05", "since": "06/05/2027"},
        {"number": "1003", "account": "SAMPLE ÁGUA À VISTA ÂNCORA SUL", "agency": "103", "opening": "999999999,99", "now": "1,00", "since": "29/02/2028"},
        {"number": "9999999999", "account": "SAMPLE TRÊS ÍNDIOS ÓLEO ÚNICO", "agency": "99999", "opening": "10,50", "now": "100000,01", "since": "31/12/1999"},
        {"number": "1005", "account": "SAMPLE PINGÜIM DO VOVÔ Nº 5", "agency": "7", "opening": "12345678,90", "now": "1000,00", "since": "01/01/2000"},
    ],
}


def book_sha(files):
    """The same number as crates/check gives: each name and each file with its length in front."""
    h = hashlib.sha256()
    for name in sorted(files):
        for part in (name.encode(), files[name]):
            h.update(len(part).to_bytes(8, "little") + part)
    return h.hexdigest()


def runs(a, b):
    """Where two files differ. Changes less than 8 bytes apart are told as one."""
    out = []
    for i in range(len(b)):
        if i >= len(a) or a[i] != b[i]:
            if out and i - out[-1][1] < 8:
                out[-1][1] = i + 1
            else:
                out.append([i, i + 1])
    return [[x, b[x:y].hex()] for x, y in out]


def read(folder, names):
    return {n: open(f"{folder}/{n}", "rb").read() for n in names}


def one(program, values, out):
    book = whole(program)
    t = Typist(f"/m/{program}", book)
    try:
        t.open_form()
        began = time.time()
        t.fill(values)
        t.save()
        key = next(b["key"] for b in t.map["boxes"] if b["column"] == t.map["keyColumn"])
        t.open_row(values[key])
        ms = int((time.time() - began) * 1000)
        again = t.read_all()
    finally:
        t.p.stop()
    names = t.manifest["bookFiles"]
    before, after = read(book, names), read(t.p.work, names)
    new = set(os.listdir(t.p.work)) - set(os.listdir(book))
    fixed = {n: hashlib.sha256(open(f"{t.p.work}/{n}", "rb").read()).hexdigest() for n in t.manifest["fixedFiles"]}
    old_rows, rows = (dbf.rows(x[t.map["file"]]) for x in (before, after))
    held = {b["key"]: rows[-1][1][b["column"]].strip(b" ").hex() for b in t.map["boxes"]}
    problems = [w for w, bad in {
        "reopened differs": again != values, "an old row changed": rows[:-1] != old_rows, "not one new row": len(rows) != len(old_rows) + 1,
        f"new files {sorted(new)}": bool(new), "the program itself changed": fixed != t.manifest["fixedFiles"],
    }.items() if bad]
    save = {"run": {"values": values, "again": again, "ms": ms}, "rows": len(old_rows), "key": values[key], "parent": book_sha(before), "sha": book_sha(after), "fields": held,
            "changes": {n: runs(before[n], after[n]) for n in names if before[n] != after[n]}}
    with open(out, "w", encoding="utf8") as f:
        json.dump(save, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return problems, ms


if __name__ == "__main__":
    program, folder = sys.argv[1:3]
    good = 0
    for n, values in enumerate(RECORDS[program], 1):
        try:
            problems, ms = one(program, values, f"{folder}/{program}-{n}.json")
        except (Stop, OSError) as e:
            problems, ms = [str(e)], 0
        good += not problems
        print("PASS" if not problems else "FAIL", f"{program} record {n}, {ms / 1000:.1f} s", *problems, flush=True)
    print(f"{good} of {len(RECORDS[program])} typed, seen, stored and reopened. The checker comes next")
    sys.exit(good != len(RECORDS[program]))

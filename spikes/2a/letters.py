"""Which of the 223 bytes from 0x20 to 0xFF can each program take (all but 0x7F, which wipes the word before it)? letters.py <out folder> <program> [way ...]

A byte passes only if it went in as one key, the box shows it, and the saved file holds what the box showed.
"""
import json, sys, time
import shops
from old import NotInBox, SCAN, _SHIFT, table

OUT, NAME, *WAYS = sys.argv[1:]
FREE = {"sccv": ["name", "address", "city"], "alankar": ["address", "address2", "address3"], "camera3": ["address", "district"], "fluxo": ["account"]}[NAME]
MUST = {"sccv": {"state": "SP", "group": "N"}, "alankar": {"name": "SAMPLE"}, "camera3": {"name": "SAMPLE", "cpf": "11111111111"}, "fluxo": {}}[NAME]
letters = table(shops.PROGRAMS[NAME]["letters"])


def scan(byte, way):
    if way == "zero_scan_code" or (byte > 126 and way == "scan_code"):
        return 0
    return 0x39 if way == "space_scan_code" else SCAN.get(_SHIFT.get(chr(byte), chr(byte).lower()), 0)


def batch(codes, way, code):
    """One new record. Returns {typed byte: (byte on the screen or None, byte in the file or None)}."""
    p, got, where = shops.start(NAME), {}, {}
    shops.open_form(p, NAME, code=str(code))
    codes = list(codes)
    for box in shops.BOXES[NAME]:
        at = shops.at(NAME, box)
        if box not in FREE:
            p.fill(at, str(code) if box == "number" else MUST.get(box, ""))
            continue
        p.cursor_in(at)
        p.push([(SCAN["x"], ord("X"))])  # a first letter, so a space or a refused key is never at the start
        time.sleep(0.05)
        while codes and p.cursor()[1] < at[1] + at[2] - 2:
            b = codes.pop(0)
            before, r = p.cursor(), at[0]
            p.push([(scan(b, way), b)])
            end = time.time() + 0.3
            while p.cursor() == before and time.time() < end:
                time.sleep(0.003)
            if p.cursor() == before:
                got[b] = (None, None)
                p.push([(0x39, 32)])  # if it was the first half of an accent, a space ends it
                time.sleep(0.06)
                now = p.cursor()
                if now != before:
                    got[b] = (f"waits for the next key, then shows {bytes(p.frame()['cells'][r * 80 + before[1]:r * 80 + now[1]]).hex()}", None)
                continue
            if p.cursor()[0] != r:
                raise NotInBox(f"byte {b:#x} moved the cursor out of the box to {p.cursor()}")
            where[b] = (box, before[1] - at[1])
            got[b] = (p.frame()["cells"][r * 80 + before[1]], None)
        p.press("Enter", wait=0.06)
    shops.save(p, NAME)
    p.stop()
    new = next(r for _, r in reversed(shops.rows(p, NAME)) if any(v.startswith(b"X") for v in r.values()))
    for b, (box, i) in where.items():
        got[b] = (got[b][0], new[shops.BOXES[NAME][box][3]][i])
    return got, codes


for way in WAYS or ["scan_code", "zero_scan_code", "space_scan_code"]:
    left, all_, code = [b for b in range(0x20, 0x100) if b != 0x7F], {}, 903
    while left:
        got, left = batch(left, way, code)
        all_.update(got)
        code += 1
    same = [b for b, (s, f) in all_.items() if s == b == f]
    other = {b: (s, f) for b, (s, f) in all_.items() if s is not None and not isinstance(s, str) and (s != b or f != b)}
    lost = {b: s for b, (s, f) in all_.items() if s is None or isinstance(s, str)}
    show = lambda bs: "".join(letters[b] for b in bs)
    json.dump({"program": NAME, "way": way, "same": same, "changed": other, "refused": lost}, open(f"{OUT}/letters-{NAME}-{way}.json", "w"))
    print(f"{NAME} {way}: {len(all_)} tried, {len(same)} the same on key, screen and file")
    print("  same:", show(same))
    print("  changed:", " ".join(f"{letters[b]}>{letters[s]}" + ("" if s == f else f"(file {f:#x})") for b, (s, f) in other.items()))
    print("  refused:", {letters[b]: v for b, v in lost.items()})

"""Short test 2a. Run inside the container: test_2a.py <out folder> [test names]

Every test prints PASS or FAIL with what was measured. Results also go to 2a.json.
"""
import json, os, signal, sys, tempfile, time
import shops
from old import Old, RingFull, WrongMode, LIMITS, RING, SCAN, scan_of, table

OUT = sys.argv[1]
only = sys.argv[2:]
results = {}
PLACES = {k: v for k, v in shops.PROGRAMS.items() if k != "dhpos"}  # the cash register is a list, not a form. It has its own tests: test_dhpos.py


def com(*parts):
    return bytes.fromhex("".join(parts).replace(" ", ""))


# Four tiny programs of our own, a few bytes each.
BUSY = com("B400 CD1A 89D3 83C35B", "F4 B400 CD1A 39DA 72F7", "C3")  # wait 5 seconds and never look at a key
GRAPHICS = com("B81300 CD10 B400 CD16 B80300 CD10 C3")  # draw mode 13h until a key comes
SECOND = com("B80105 CD10 B402 B701 BA0705 CD10 B85A09 BB0701 B90300 CD10 B400 CD16 B80005 CD10 C3")  # page 1, three Z at row 5, column 7


LINES = {  # how a real program asks for more lines: a smaller letter shape in mode 3
    43: com("B80112 B330 CD10 B80300 CD10 B81211 B300 CD10 C3"),
    50: com("B80212 B330 CD10 B80300 CD10 B81211 B300 CD10 C3"),
    28: com("B80212 B330 CD10 B80300 CD10 B81111 B300 CD10 C3"),
}


def prompt(files, **conf):
    """A plain DOS prompt with our own small files."""
    folder = tempfile.mkdtemp()
    for name, body in files.items():
        open(f"{folder}/{name}", "wb").write(body)
    p = Old(folder, ["cls"], work="/tmp/own", conf=conf)
    assert p.wait_for("C:\\>"), "no prompt"
    time.sleep(0.2)
    return p


def line(p, text, wait=0.5):
    p.type(text)
    p.press("Enter", wait=wait)


def test(fn):
    name = fn.__name__
    if only and name not in only:
        return fn
    t = time.time()
    try:
        ok, note = fn()
    except Exception as e:
        ok, note = False, f"stopped with {type(e).__name__}: {e}"
    for left in list(Old.running):
        left.stop()
    results[name] = {"pass": bool(ok), "note": note, "seconds": round(time.time() - t, 1)}
    print(f"{'PASS' if ok else 'FAIL'} {name}: {note}", flush=True)
    return fn


@test
def if_match_rules():
    p = prompt({})
    spot = 0x4F0  # 16 bytes that DOS keeps free for programs to talk through
    p.write(spot, b"abcdefgh")
    got = {
        "same": p.write(spot, b"ABCDEFGH", only_if=b"abcdefgh"),
        "different": p.write(spot, b"zzzzzzzz", only_if=b"abcdefgh"),
        "shorter_same": p.write(spot, b"12345678", only_if=b"ABCD"),
        "shorter_different": p.write(spot, b"12345678", only_if=b"zz"),
        "longer_same": p.write(spot, b"xy", only_if=b"12345678"),
    }
    left = p.read(spot, 8)
    bad = p._call("PUT", f"/api/v1/memory/{spot}", b"??", {"Content-Type": "application/octet-stream", "If-Match": "not base64!"})
    quoted = p._call("PUT", f"/api/v1/memory/{spot}", b"??", {"Content-Type": "application/octet-stream", "If-Match": '"eHkz"'})
    after = p.read(spot, 8)
    p.stop()
    return got["same"] == 200 and got["different"] == 412, f"{got}, then the memory was {left!r}. Not base64: {bad[0]} {bad[1][:60]!r}. In quotes, like the web standard: {quoted[0]}. Memory at the end {after!r}"


@test
def one_write_moves_key_and_tail_together():
    p = prompt({"BUSY.COM": BUSY})
    line(p, "busy", 0.3)
    p.push([(0, ord("Q"))])
    lo, hi, head, tail, raw = p.ring()
    p.stop()
    return tail - head == 2 and raw[4 + head - lo] == ord("Q"), f"ring {lo:#x} to {hi:#x}, one PUT of 36 bytes with If-Match over all 36 wrote the key and moved the tail from {head:#x} to {tail:#x}"


@test
def full_ring_refuses():
    p = prompt({"BUSY.COM": BUSY})
    line(p, "busy", 0.3)
    word = "abcdefghijklmn"  # 14 keys
    for ch in word:
        p.push([(SCAN[ch], ord(ch))])
    before = p.read(RING, 36)
    try:
        p.push([(SCAN["o"], ord("o"))])
        refused = "no"
    except RingFull as e:
        refused = str(e)
    same = p.read(RING, 36) == before
    p.wait_for("C:\\>" + word, 8)
    shown = [x for x in p.text() if word in x]
    p.stop()
    return refused != "no" and same and bool(shown), f"key 15 refused ({refused}), ring unchanged: {same}, after the program woke up all 14 arrived: {shown}"


@test
def two_keys_in_one_tick():
    notes, ok = [], True
    for name in PLACES:
        p = shops.start(name)
        shops.open_form(p, name)
        first = shops.at(name, "name")
        p.push([(SCAN["a"], ord("A")), (SCAN["b"], ord("B"))])
        p.drained()
        time.sleep(0.2)
        got = p.box(first)
        ok &= got == "AB"
        notes.append(f"{name} {got!r}")
        p.stop()
    return ok, "two keys in one write: " + ", ".join(notes)


@test
def race_with_the_program_is_seen():
    """Keys go in while the program takes keys out. No key may be lost, and a write from an old picture of the ring must be refused."""
    p = prompt({})
    text = "abcdefghijklmnopqrstuvwxyz0123456789" * 2
    refused = 0
    for ch in text:
        while True:
            try:
                refused += p.push([(SCAN[ch], ord(ch))])
                break
            except RingFull:
                time.sleep(0.005)
    p.drained()
    time.sleep(0.3)
    shown = "".join(p.text())
    # and on purpose: read the ring, let the program take a key, then write with the old picture
    lo, hi, head, tail, raw = p.ring()
    p.push([(SCAN["z"], ord("z"))])
    p.drained()
    stale = p.write(RING, raw, only_if=raw)
    p.stop()
    return text in shown and stale == 412, f"{len(text)} keys with no pause, {refused} were told 412 and tried again, all on the screen: {text in shown}. A write from an old picture of the ring gets {stale}"


@test
def fifty_paced_keys_none_lost():
    notes, ok = [], True
    one, two = "SAMPLE, MARIA JOSE ANA DOE ", "14 Example Street/B-22"
    for name in PLACES:
        for gap in (0.03, 0.0):
            p = shops.start(name)
            shops.open_form(p, name)
            boxes = [shops.at(name, "name")] + ([shops.at(name, "number")] if name == "camera3" else []) + [shops.at(name, "address")]
            t = time.time()
            for ch in one:
                p.type(ch, gap=gap, wait=0)
            keys = len(one)
            for b in boxes[1:]:
                p.press("Enter", wait=0.02)
                keys += 1
                p.cursor_in(b)
            for ch in two[: 50 - keys]:
                p.type(ch, gap=gap, wait=0)
                keys += 1
            spent = time.time() - t
            time.sleep(0.15)
            a, b = p.box(boxes[0]), p.box(boxes[-1])
            want = two[: 50 - len(one) - len(boxes) + 1]
            good = a == one.strip() and b == (want.upper() if name == "sccv" else want)
            ok &= good and keys == 50
            notes.append(f"{name} gap {int(gap * 1000)} ms: {keys} keys in {spent:.1f} s, {'0 lost' if good else 'NOT the same: ' + repr((a, b))}")
            p.stop()
    return ok, "; ".join(notes)


@test
def text_is_right_on_screen_and_in_the_file():
    notes, ok = [], True
    for name in PLACES:
        p = shops.start(name)
        shops.open_form(p, name)
        want = {"name": "SAMPLE, ONEIL/ANA-2", "address": "Apt 4/B, 12-14 Main St. #7 (rear) & Co"[:33]}
        for box in shops.BOXES[name]:
            text = want.get(box, "")
            if name == "camera3" and box == "cpf":
                text = "11111111111"
            if name == "sccv":
                text = {"state": "SP", "group": "N"}.get(box, text)
            p.fill(shops.at(name, box), text)
        seen = {}
        if name == "alankar":  # its question covers part of the form
            seen = dict(want)
        else:
            seen = {k: p.box(shops.at(name, k)) for k in want}
        shops.save(p, name)
        p.stop()
        new = shops.rows(p, name)[-1][1]
        file = {k: new[shops.BOXES[name][k][3]].decode("ascii").rstrip() for k in want}
        good = all(seen[k].upper() == want[k].upper() and file[k] == seen[k] for k in want)
        ok &= good
        notes.append(f"{name} {'same' if good else 'NOT SAME'} {file}")
    return ok, "; ".join(notes)


@test
def slash_in_a_name_opens_no_menu():
    notes, ok = [], True
    for name in PLACES:
        for way in ("scan_code", "zero_scan_code", "space_scan_code"):
            p = shops.start(name)
            shops.open_form(p, name)
            box = shops.at(name, "name")
            before = p.text()
            for ch in "A/B":
                p.push([(scan_of(ch, way), ord(ch))])
                p.drained()
                time.sleep(0.05)
            time.sleep(0.2)
            now = p.text()
            others = [i for i in range(25) if i != box[0] and now[i] != before[i]]
            clock = [i for i in others if name == "camera3" and i == 0]
            good = p.box(box) == "A/B" and others == clock
            ok &= good
            notes.append(f"{name} {way}: {'fine' if good else (p.box(box), others)}")
            p.stop()
    return ok, "; ".join(notes)


@test
def caps_lock_on_all_26_letters():
    notes, ok = [], True
    alphabet = "abcdefghijklmnopqrstuvwxyz"
    for name in PLACES:
        p = shops.start(name)
        shops.open_form(p, name)
        flags = p.read(0x417, 1)[0]
        p.write(0x417, bytes([flags | 0x40]))
        p.fill(shops.at(name, "name"), "SAMPLE")
        if name == "camera3":
            p.fill(shops.at(name, "number"), "")
        box = shops.at(name, "address")
        p.cursor_in(box)
        p.type(alphabet, wait=0.2)
        got, on = p.box(box), bool(p.read(0x417, 1)[0] & 0x40)
        good = got == (alphabet.upper() if name == "sccv" else alphabet)
        ok &= good
        notes.append(f"{name} caps lock on: {on}, box {got!r}")
        p.stop()
    return ok, "; ".join(notes)


def bytes_into(name, codes, limit=0.25):
    """Type raw (scan, letter byte) pairs into the free box. Returns what the box shows for each: a byte, or None if refused."""
    p = shops.start(name)
    shops.open_form(p, name)
    p.fill(shops.at(name, "name"), "SAMPLE")
    if name == "camera3":
        p.fill(shops.at(name, "number"), "")
    box = shops.at(name, "address")
    p.cursor_in(box)
    seen = []
    for scan, letter in codes:
        where = p.cursor()
        p.push([(scan, letter)])
        end = time.time() + limit
        while p.cursor() == where and time.time() < end:
            time.sleep(0.004)
        seen.append(p.frame()["cells"][where[0] * 80 + where[1]] if p.cursor() != where else None)
    return p, seen


@test
def accent_byte_typed_through_ring():
    notes, ok = [], True
    for name, word in (("sccv", "ção ÁÉÍÓÚ âêô ãõ ü"), ("camera3", "ção ÁÉÍÓÚ âêô ãõ ü"), ("alankar", "é ñ ü ç")):
        letters = table(PLACES[name]["letters"])
        codes = [(0, letters.index(c)) if ord(c) > 126 else (scan_of(c), ord(c)) for c in word]
        p, seen = bytes_into(name, codes)
        shown = "".join("?" if b is None else letters[b] for b in seen)
        # SCCV makes capitals of plain letters only: an accented small letter stays small
        good = shown == ("".join(c.upper() if ord(c) < 128 else c for c in word) if name == "sccv" else word)
        ok &= good
        notes.append(f"{name} typed {word!r}, box shows {shown!r}")
        p.stop()
    return ok, "; ".join(notes)


@test
def byte_e0_and_f0_reach_the_box():
    notes, ok = [], True
    for name in PLACES:
        for scan, label in ((0, "scan code 0"), (0x39, "space bar's code")):
            p, seen = bytes_into(name, [(scan, 0xE0), (scan, 0xF0)])
            if scan == 0:
                ok &= seen == [0xE0, 0xF0]
            notes.append(f"{name} with {label}: {[None if b is None else hex(b) for b in seen]}")
            p.stop()
    return ok, "; ".join(notes)


@test
def second_page_is_read():
    p = prompt({"SECOND.COM": SECOND})
    line(p, "second")
    f, row = p.frame(), p.text()[5]
    p.press("Enter")
    back = p.frame()["page"]
    p.stop()
    return f["page"] == 1 and f["cursor"] == [5, 7] and row[7:10] == "ZZZ" and back == 0, f"page {f['page']}, cursor {f['cursor']}, row 5 {row!r}, then page {back}"


@test
def unknown_mode_stops():
    p = prompt({"DRAW.COM": GRAPHICS})
    line(p, "draw")
    try:
        p.frame()
        said = None
    except WrongMode as e:
        said = str(e)
    p.press("Enter")
    fine = p.frame()["mode"]
    line(p, "mode co40")
    try:
        p.frame()
        narrow = None
    except WrongMode as e:
        narrow = str(e)
    p.stop()
    return bool(said) and bool(narrow) and fine == 3, f"drawing mode: {said!r}. 40 columns: {narrow!r}. After it, mode {fine} again"


@test
def reads_43_and_50_lines():
    got, ok = {}, True
    for rows in (43, 50, 28):
        p = prompt({"TALL.COM": LINES[rows]})
        line(p, "tall", 0.6)
        line(p, "echo LINES", 0.4)
        try:
            f = p.frame()
            got[rows] = f"read {f['rows']} lines, {len(f['cells'])} letters, found the word: {any('LINES' == x for x in p.text())}"
            ok &= rows != 28 and f["rows"] == rows and any("LINES" == x for x in p.text())
        except WrongMode as e:
            got[rows] = f"refused: {e}"
            ok &= rows == 28
        p.stop()
    p = prompt({})
    line(p, "mode 80x50", 0.6)
    try:
        p.frame()
        got["the emulator's own MODE command"] = "accepted"
    except WrongMode as e:
        got["the emulator's own MODE command"] = f"refused: {e}"
    p.stop()
    return ok, str(got)


@test
def black_and_white_card():
    p = prompt({}, machine="hercules")
    line(p, "echo MONO", 0.4)
    f = p.frame()
    seen = any("MONO" == x for x in p.text())
    p.stop()
    return f["mode"] == 7 and seen, f"mode {f['mode']}, text read from B0000: {seen}"


@test
def file_locking_on_and_off():
    notes, ok = [], True
    for name in PLACES:
        for lock in ("off", "on"):
            p = shops.start(name, file_locking=lock)
            shops.open_form(p, name)
            for box in shops.BOXES[name]:
                text = {"name": "SAMPLE LOCK"}.get(box, "")
                text = {("camera3", "cpf"): "11111111111", ("sccv", "state"): "SP", ("sccv", "group"): "N"}.get((name, box), text)
                p.fill(shops.at(name, box), text)
            shops.save(p, name)
            p.stop()
            found = any(b"SAMPLE LOCK" in v for _, r in shops.rows(p, name) for v in r.values())
            ok &= found
            notes.append(f"{name} {lock}: {'saved' if found else 'NOT saved'}")
    return ok, "; ".join(notes)


@test
def camera3_eats_an_apostrophe():
    """Camera3 waits after ' ^ ` ~ for a letter to put the accent on. O'NEIL loses its mark and D'AVILA becomes another name."""
    notes, ok = [], True
    for typed, want in (("O'NEIL", "ONEIL"), ("D'AVILA", "D\u00c1VILA"), ("O''NEIL", "O'NEIL"), ("a~~b", "a~b"), ("a^^b", "a^b"), ("a``b", "a`b")):
        p = shops.start("camera3")
        shops.open_form(p, "camera3")
        p.fill(shops.at("camera3", "name"), "SAMPLE")
        p.fill(shops.at("camera3", "number"), "")
        box = shops.at("camera3", "address")
        p.cursor_in(box)
        p.type(typed, wait=0.2)
        got = p.box(box)
        ok &= got == want
        notes.append(f"{typed} shows {got}")
        p.stop()
    return ok, "; ".join(notes)


@test
def byte_7f_wipes_the_word_before_it():
    p = shops.start("alankar")
    shops.open_form(p, "alankar")
    p.fill(shops.at("alankar", "name"), "SAMPLE")
    p.cursor_in(shops.at("alankar", "address"))
    p.type("one two three")
    p.push([(0, 0x7F)])
    time.sleep(0.2)
    got = p.box(shops.at("alankar", "address"))
    p.stop()
    return got == "one two", f"after 'one two three' and byte 7F the box shows {got!r}. Never send this byte"


def emulator_pid():
    return next(int(x) for x in os.listdir("/proc") if x.isdigit() and open(f"/proc/{x}/comm").read().strip() == "dosbox")


def use_of(pid, seconds):
    """Share of one processor over the next seconds, in percent."""
    def spent():
        s = open(f"/proc/{pid}/stat").read().rsplit(")", 1)[1].split()
        return (int(s[11]) + int(s[12])) / os.sysconf("SC_CLK_TCK")
    a, t = spent(), time.time()
    time.sleep(seconds)
    return 100 * (spent() - a) / (time.time() - t)


@test
def idle_program_can_be_frozen():
    """What a program eats while it only waits for a key, and what is left when we stop the emulator's process."""
    notes, ok = [], True
    for name in PLACES:
        for cycles in ("20000", "3000"):
            p = shops.start(name, cpu_cycles=cycles)
            shops.open_form(p, name)
            pid = emulator_pid()
            awake = use_of(pid, 3)
            mem = int(next(x for x in open(f"/proc/{pid}/status") if x.startswith("VmRSS")).split()[1]) // 1024
            tick = lambda: int.from_bytes(p.read(0x46C, 4), "little") / 18.2065
            before, t = tick(), time.time()
            os.kill(pid, signal.SIGSTOP)
            frozen = use_of(pid, 3)
            os.kill(pid, signal.SIGCONT)
            behind = time.time() - t - (tick() - before)
            p.fill(shops.at(name, "name"), "SAMPLE AFTER THE STOP")
            good = p.box(shops.at(name, "name")) == "SAMPLE AFTER THE STOP" and frozen < 1
            ok &= good
            notes.append(f"{name} {cycles} cycles: {awake:.0f}% awake, {frozen:.1f}% frozen, {mem} MB, next keys fine: {good}, DOS clock {behind:.1f} s behind")
            p.stop()
    return ok, "; ".join(notes)


if __name__ == "__main__":
    json.dump(results, open(f"{OUT}/2a.json", "w"), indent=1, ensure_ascii=False)
    print(f"{sum(r['pass'] for r in results.values())} of {len(results)} pass")

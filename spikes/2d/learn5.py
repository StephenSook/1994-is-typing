"""learn5.py: learn4.py with general repairs, made after the sealed program failed blind. docs/spikes/2d.md lists each version.

Same job and same arguments as learn4.py: from an open form, find the boxes, find the save step, look in the data files.
Five endings on five fresh copies, as before, and one more copy for each key that the screen itself shows.
No rule here names a program, one of its words, or a place on its screen.

  R1  A new row counts only when it is alive. A row that carries the "deleted" star is not a record.
  R2  Try the keys that the screen shows as keys (OK<F10>), save words first. Never those that delete, print, leave or help.
  R3  The cursor says if we left a box. Typing a letter to test it is not needed.
  R4  Pick from a list: a box that shows nothing or refuses gets values the shop used, then the letters A to Z,
      then the key that the screen offers for a list. A window that opens is a list: Enter takes its line.
  R5  A box that already holds a value keeps it when it refuses ours.
  R6  A full box moves on by itself: stop typing when the cursor leaves, and press Enter only when it is still inside.
  R7  Cells that change while no key is pressed (a clock) are not looked at.
  R9  (version 2) Printed marks inside a box, like / - ( ) . ' are part of it: 12/03/94 is one box and not three.
  R10 (version 2) Borrow first from the column whose name starts most like the label.
  R11 (version 3) A row of answers with a save word in it, like [Save] [Change]: go to that word and press Enter, or press its first letter.
  R12 (version 3) A box that shows a date mask gets a made-up date. A value that left no mark in the box is not an answer.
  R8  Back in a box we had before: the form is full. Stop, so that one copy makes one record.

What it writes down: its own made-up values. For a value from the old records or one that stood in the box, only the kind
and the length. For the screen, only labels with such values taken out, and words from the fixed lists below.
Old records can hold real people.
"""
import json, os, re, struct, sys, time, unicodedata
from multiprocessing import Pool

from find7 import P, press
from lib import Dos, sync_playwright

VERSION = 4
FILL = 150  # seconds for filling one form
ENDS = [[], ["S"], ["F2"], ["Y"], ["X"], ["shown1"], ["shown2"], ["shown3"]]
YES_NO = re.compile(r"[(\[]\s*(\w)\s*/\s*(\w)\s*[)\]]")
KEY_NAME = r"F\d{1,2}|PgDn|End|Ins|Enter|Invio|Return"
SHOWN = [re.compile(rf"([^\W\d_]{{2,}})\s*[<(\[]\s*({KEY_NAME})\s*[>)\]]", re.I), re.compile(rf"\b({KEY_NAME})\b[>)\]]?\s*[-=:]\s*([^\W\d_]{{2,}})", re.I)]
SAVE = re.compile(r"^(ok|sav|salv|grav|conf|regis|guard|enreg|speich|accep|accet|acept|valid|fine|end|done|post)", re.I)
PICK = re.compile(r"^(ok|sav|salv|grav|confir|regis|guard|enreg|speich|accep|accet|acept)", re.I)
LIST = re.compile(r"^(look|list|elenc|cerc|busc|proc|sear|find|selec|selez|scel|esco|pick|choo|tabel)", re.I)
NEVER = re.compile(r"^(esc|esci|exit|quit|sai|usci|abort|aband|annul|cancel|canc|del|dele|elim|exclu|apag|borra|clear|purge|print|stamp|imprim|help|aiuto|ajuda|ayuda|calc|space|espa|close|chiud|fech)", re.I)
NO = re.compile(r"inv[aá]lid|\berro|error|not found|n[aã]o |non |errat", re.I)

plain = lambda t: re.sub(r"[^A-Z0-9]", "", unicodedata.normalize("NFD", t.upper()))
probe = lambda i: f"{7 + i % 3}{3100 + i * 37}"


def tables(files):
    """{file: (columns, [(alive, {column: bytes})])} of every dBase table."""
    got = {}
    for name, b in files.items():
        try:
            if len(b) < 66 or b[0] not in (3, 0x83, 0xF5, 0x8B, 0x30):
                continue
            count, head, size = struct.unpack("<IHH", b[4:12])
            cols, at = [], 32
            while b[at] != 13:
                cols.append((b[at : at + 11].split(b"\0")[0].decode("ascii"), chr(b[at + 11]), b[at + 16]))
                at += 32
            rows = []
            for i in range(count):
                r, p, one = b[head + i * size : head + (i + 1) * size], 1, {}
                for k, _, n in cols:
                    one[k] = r[p : p + n]
                    p += n
                rows.append((r[:1] != b"*", one))
            got[name] = (cols, rows)
        except (IndexError, UnicodeDecodeError, struct.error):
            pass
    return got


def borrow(T, label, cp):
    """Values the shop used before, a column with the same name first."""
    L, scored, first = plain(label)[-14:], [], []
    for cols, rows in T.values():
        for i, (k, kind, _) in enumerate(cols):
            K = plain(k)
            near = len(os.path.commonprefix([L, K]))  # R10
            near = near if near >= 4 or near == min(len(L), len(K)) else 1 if L and (L[:4] in K or K[:4] in L) else 0
            for age, (_, r) in enumerate(rows[-3:][::-1]):
                v = r[k].decode(cp, "replace").strip()
                if not v or kind not in "CNFD":
                    continue
                if kind == "D" and len(v) == 8:  # the file holds 19940312, the screen wants day, month and two digits of the year
                    v = v[6:] + v[4:6] + v[2:4]
                    if near:  # some countries put the month first
                        scored.append((-near, age + 0.5, v[2:4] + v[:2] + v[4:]))
                if near:
                    scored.append((-near, age, v))
                elif i == 0 and len(v) < 9:
                    first.append(v)
    same = [v for _, _, v in sorted(scored)]
    return list(dict.fromkeys(same))[:5] + list(dict.fromkeys(first))[:4]


def keys_shown(lines):
    """[(word, key)] that the screen itself offers."""
    got = []
    for line in lines:
        got += [(w, k) for w, k in SHOWN[0].findall(line)] + [(w, k) for k, w in SHOWN[1].findall(line)]
    name = lambda k: {"INVIO": "ENTER", "RETURN": "ENTER"}.get(k.upper(), k.upper())
    return list(dict.fromkeys((w, name(k)) for w, k in got if not NEVER.match(w)))


def scrub(text, old):
    """Take every old value out of a label."""
    for v in sorted((v for v in old if len(v) >= 3 and v in text), key=len, reverse=True):
        text = text.replace(v, "[old]")
    return text


class Copy:
    def __init__(self, d):
        self.d, self.idle, self.old = d, set(), set()

    def look(self):
        lines = self.d.settle(4, 0.07)
        cells = [0 if i in self.idle else c[:2] for i, c in enumerate(self.d.cells)]
        return lines, cells, self.d.p.cursor()

    def find_clock(self):
        """R7. Watch the screen for a while with no key pressed."""
        first = self.look()[1]
        for _ in range(3):
            time.sleep(0.8)
            self.idle |= {i for i, (a, b) in enumerate(zip(first, self.look()[1])) if a != b}

    def put(self, text, at, line):
        """R6 and R9. Returns what was typed before the cursor left the box, and how far the box reached."""
        done, last = "", at[1]
        for c in text:
            here = self.d.p.cursor()
            if done:
                skipped = line[last + 1 : here[1]]
                if here[0] != at[0] or not last <= here[1] <= last + 4 or not re.fullmatch(r"[^\w\s│║|]*", skipped):
                    break
                last = here[1]
            if c == " ":
                self.d.key("SPACE")
            elif c.isalnum():
                self.d.key(c)
            else:
                continue
            done += c
        return done, last + 1 - at[1]


differ = lambda a, b: sum(x != y for x, y in zip(a[1], b[1]))
inside = lambda cur, at, n: cur[0] == at[0] and at[1] <= cur[1] <= at[1] + max(n, 1)


def question(now, before):
    for a, b in zip(now[0], before[0]):
        m = YES_NO.search(a)
        if m and a != b:
            return m[1]


def window(now, before):
    """R4. Did a list open? Many cells changed, on three lines or more, and the cursor or the frame is not in the box."""
    rows = {i // 80 for i, (a, b) in enumerate(zip(now[1], before[1])) if a != b}
    return len(rows) >= 3 and differ(now, before) >= 40


def answers(c, now, before):
    """R11. A row of words that was not on the form, with a save word in it. Returns True when that word was chosen."""
    rows = []
    for n, (a, b) in enumerate(zip(now[0], before[0])):
        if a == b:
            continue
        # (version 4) Answers stand apart: in brackets, or with two spaces or more between them. A title is one phrase.
        for order, shape in enumerate((r"(?<=[\[<])\s*[^\W\d_][^\[\]<>]*(?=[\]>])", r"[^\W\d_]+(?: [^\W\d_]+)*")):
            words = [(m.start(), m.end(), m[0].strip()) for m in re.finditer(shape, a) if m[0] not in b]
            good = next((w for w in words if PICK.match(w[2])), None)
            if good and len(words) >= 2:
                rows.append((order, n, words, good))
    for _, n, words, good in sorted(rows)[:1]:
        for _ in range(6):
            row, col = c.d.p.cursor()
            on = next((w for w in words if row == n and w[0] - 1 <= col <= w[1]), None)
            if on is None:
                c.d.key(plain(good[2])[0])
                return True
            if on[2] == good[2]:
                c.d.key("ENTER")
                return True
            c.d.key("RIGHT" if col < good[0] else "LEFT")
            time.sleep(0.1)
    return False


def label(line, col):
    return re.split(r"[:.]{1,}\s*[^:.]*$", line[:col])[0][-16:].strip(" │║|") or "box"


def one_box(c, T, cp, i, trace):
    """Fill the box under the cursor. Returns (label, what went in) or None when nothing works."""
    d, before = c.d, c.look()
    at = before[2]
    held = re.split(r"\s{2,}|[│║|]", before[0][at[0]][at[1] :])[0].strip() if at[0] < 25 else ""
    held = held if re.search(r"\w", held) else ""
    line = before[0][at[0]] if at[0] < 25 else " " * 80
    typed, wide = c.put(probe(i), at, line)
    most = wide
    after = c.look()
    name = scrub(label(before[0][at[0]], at[1]), c.old) if at[0] < 25 else "box"
    date = [("010180", "date")] if re.match(r"[ \d]{2}/[ \d]{2}/[ \d]{2}", line[at[1] :]) else []

    def left():
        now = c.look()
        if inside(now[2], at, most):
            d.key("ENTER")
            now = c.look()
        if window(now, before) and not inside(now[2], at, 16):  # a list, or a new page
            return "window" if now[2][0] != at[0] or now[2][1] < at[1] else "yes"
        if any(NO.search(a) and a != b for a, b in zip(now[0], before[0])):
            d.key("ENTER")
            now = c.look()
            return "yes" if not inside(now[2], at, 16) and not any(NO.search(a) and a != b for a, b in zip(now[0], before[0])) else "no"
        return "no" if inside(now[2], at, most) else "yes"

    shown = any(ch in "".join(after[0])[at[0] * 80 + at[1] : at[0] * 80 + at[1] + 14] for ch in typed)
    if shown or not inside(after[2], at, wide):
        if left() != "no":
            return name, typed, "ours"
    tries = date + [(held, "kept")] * bool(held) + [(v, "borrowed") for v in borrow(T, name, cp)] + [("", "empty")] + [(chr(65 + n), "letter") for n in range(26)]
    for value, how in tries:
        for _ in range(3):
            d.key("HOME")
        for _ in range(16):
            d.key("DEL")
        typed, wide = c.put(value, at, line)
        most = max(most, wide)
        mark = "".join(c.look()[0])[at[0] * 80 + at[1] :][:20]
        if value and how != "letter" and inside(c.d.p.cursor(), at, 0) and not any(ch in mark.upper() for ch in typed.upper()):
            continue
        if value and how == "letter" and inside(d.p.cursor(), at, 0) and before[0] == c.look()[0]:
            continue  # it did not take the letter
        if left() != "no":
            return name, value, how
    for word, key in keys_shown(before[0]):
        if LIST.match(word):
            d.key(key)
            if window(c.look(), before):
                d.key("ENTER")
                if left() != "no":
                    return name, "", f"picked from a list, {word} {key}"
    trace.append(f"{name} at {at} takes nothing")
    return None


def fill(c, T, cp, t0):
    """Go from box to box. Returns the boxes and why it stopped."""
    boxes, seen, start, i, answered, trace = [], [], c.look(), 0, [], []
    while time.time() - t0 < FILL and i < 34:
        now = c.look()
        if boxes and answers(c, now, start):
            return boxes, trace + ["chose the save word of a row"], start
        y = question(now, start)
        if y and answered[-2:] != [y, y]:
            c.d.key(y)
            time.sleep(0.15)
            if differ(now, c.look()) < 3:
                c.d.key("ENTER")
            answered.append(y)
            trace.append(f"answered {y}")
            if len(boxes) >= 4:
                return boxes, trace + ["a question after the boxes"], start
            continue
        if now[2] in seen:
            return boxes, trace + [f"back at {now[2]}"], start
        seen.append(now[2])
        got = one_box(c, T, cp, i, trace)
        i += 1
        if got is None:
            return boxes, trace, start
        own = got[2] in ("ours", "letter", "date")
        boxes.append(dict(label=got[0], at=now[2], how=got[2], **(dict(value=got[1]) if own else dict(letters=len(got[1])))))
    return boxes, trace + ["time"], start


def run(a):
    w, start, path, add, save = a
    F, C, cp = P[w]
    copy = "-".join(["copy", add, *save])
    t0, files = time.time(), F()
    T = tables(files)
    try:
        with sync_playwright() as pw:
            d = Dos(pw, files, C, cp)
            time.sleep(1.6)
            c = Copy(d)
            press(d, start + path)
            if add:
                press(d, [add])
            c.find_clock()
            form = c.look()
            c.old = {v.decode(cp, "replace").strip() for _, rows in T.values() for _, r in rows for v in r.values()}
            offers = sorted(keys_shown(form[0]), key=lambda x: (not SAVE.match(x[0]), bool(LIST.match(x[0]))))
            offers = [k for k in dict.fromkeys(k for _, k in offers) if k in ("F1", "F2", "F3", "F4", "F5", "F10", "PGDN", "END", "ENTER")]
            keys = save
            if save and save[0].startswith("shown"):
                n = int(save[0][-1]) - 1
                if n >= len(offers):
                    return dict(add=add, save=save, asked=copy, skipped="the screen shows no such key")
                keys = [offers[n]]
            boxes, trace, _ = fill(c, T, cp, t0)
            end = c.look()
            fixed = [w for l, o in zip(end[0], form[0]) if l != o for w in re.findall(r"[^\W\d_]{2,}", l) if PICK.match(w)]
            trace.append(f"at the end: question {bool(question(end, form))}, save words {[scrub(w, c.old) for w in fixed][:4]}")
            press(d, keys or ["ENTER"])
            y = question(c.look(), form)
            if y:
                d.key(y)
                d.key("ENTER")
            for _ in range(2):
                time.sleep(0.25)
                d.key("ESC")
            time.sleep(0.4)
            got = d.g.evaluate("fsReadFile", [f for f in files if not f.upper().endswith((".EXE", ".OVL", ".COM", ".CDX", ".NTX"))])
            d.b.close()
            hit = found(files, got, [b["value"] for b in boxes if b["how"] == "ours" and len(b["value"]) >= 3])
            return dict(add=add, save=keys, asked=copy, hit=hit, boxes=boxes, trace=trace, t=round(time.time() - t0))
    except Exception as e:
        return dict(add=add, save=save, asked=copy, err=f"{type(e).__name__} in line {e.__traceback__.tb_lineno}", t=round(time.time() - t0))


def found(files, got, typed):
    """R1. Only a new row that is alive, with the numbers in it."""
    import base64

    now = tables({f: base64.b64decode(b or "") for f, b in got.items()})
    old, best = tables(files), None
    for f, (_, rows) in now.items():
        was = old.get(f, (None, []))[1]
        for alive, r in rows[len(was) :]:
            where = {k: next(t for t in typed if t.encode() in v) for k, v in r.items() if any(t.encode() in v for t in typed)}
            if where and (best is None or (alive, len(where)) > (best["alive"], len(best["columns"]))):
                best = dict(file=f, alive=alive, columns=where, rows=[len(was), len(rows)], old_same=rows[: len(was)] == was)
    return best


if __name__ == "__main__":
    w, start, path = sys.argv[1], json.loads(sys.argv[2]), json.loads(sys.argv[3])
    t0, only = time.time(), os.environ.get("ONLY")
    jobs = [(w, start, path, "INS", s) for s in ENDS if not only or "+".join(s) in only.split(",")]
    print("VERSION", VERSION, flush=True)
    with Pool(int(os.environ.get("N", "4"))) as p:
        for r in p.imap_unordered(run, jobs, chunksize=1):
            hit = r.get("hit")
            print("SAVED" if hit and hit["alive"] and len(hit["columns"]) >= 2 else "no", json.dumps(r, ensure_ascii=False), flush=True)
    print("RUNS", len(jobs), f"{time.time() - t0:.0f}s")

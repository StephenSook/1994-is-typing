"""Find the boxes of one form with no knowledge of the program. find_boxes.py <program> <book folder> <out.json>

These are the rules of the finder we already had (learn4.py), on this driver. From an open form, again and again:
type a number nobody has, see where it lands, read the words left of it, press Enter. A (Y/N) question gets its first
letter. A box that refuses the number gets a value from the old records, or nothing. After the save, look for the
numbers in the program's own tables: that tells which box fills which column. What comes out is the RAW map.
It is never edited. The corrected map is programs/<id>/map.json, and programs/<id>/corrections.json lists each change.
Runs in the container, because it runs the old program.
"""
import json, os, re, sys, time

sys.path[:0] = ["/s/2a", os.path.dirname(os.path.abspath(__file__))]
import dbf, people, shops
from old import Old

NAME, BOOK, OUT = sys.argv[1:4]
QUESTION = re.compile(r"[(\[]\s*(\w)\s*/\s*(\w)\s*[)\]]")
REFUSED = re.compile(r"inv[aá]lid|erro|error|not found", re.I)
SPEC = shops.PROGRAMS[NAME]


def box_at(p):
    """The run of cells with the cursor's own colour, on the cursor's row. None when the colour does not end."""
    row, col = p.cursor()
    colours = p.frame()["colours"][row * 80 : row * 80 + 80]
    a, b = col, col
    while a > 0 and colours[a - 1] == colours[col]:
        a -= 1
    while b < 79 and colours[b + 1] == colours[col]:
        b += 1
    return [row, a, b - a + 1] if b - a < 78 else [row, col, None]


def label_left(before, at):
    left = before[at[0]].ljust(80)[: at[1]]
    words = re.split(r"[│║|]|\s{3,}", left.rstrip(" .:"))[-1]
    return re.sub(r"\s*\.*\s*:?\s*$", "", words).strip()


def tables(folder):
    return {n: dbf.rows(open(f"{folder}/{n}", "rb").read()) for n in sorted(os.listdir(folder)) if n.upper().endswith((".DBF", ".TRP"))}


def first_form(p):
    """Only the way to the form is told: the same keys a person showed once."""
    if NAME == "sccv":
        assert p.wait_for("Clientes")
        p.press("Enter", wait=0.4)
    elif NAME == "alankar":
        assert p.wait_for("ADDRESS BOOK")
        p.press("Down", "Down", "Down", "Down", "Down", "Enter")
        while not p.wait_for("INS-insert", 0.3):
            p.press("Enter", wait=0.4)
        p.press("Insert", wait=0.4)
    elif NAME == "camera3":
        assert p.wait_for("DIGITE A SENHA", 20) and p.cursor_in((22, 46, 6))
        p.type("MASTER")
        assert p.wait_for("MOVIMENTOS")
        p.press("Right", wait=0.5)
        p.press("Enter", wait=0.6)
    elif NAME == "fluxo":
        assert p.wait_for("Tecle <Enter>", 20)
        p.press("Enter", wait=0.6)
        p.press("Enter", "Enter", wait=0.6)


def settle(p):
    last = None
    for _ in range(40):
        now = (p.text(), p.cursor())
        if now == last:
            return now[0]
        last = now
        time.sleep(0.05)
    return last[0]


p = Old(BOOK, SPEC["start"], SPEC["letters"], SPEC["conf"])
first_form(p)
old = tables(p.work)
borrow = [v.decode("latin1").strip() for rows in old.values() for _, row in rows[-1:] for v in row.values() if v.strip()]
found, trace, answered = [], [], []
form = settle(p)
for step in range(40):
    now = settle(p)
    asked = next((a.strip() for a, b in zip(now, form) if a != b and QUESTION.search(a)), None)
    if asked and asked not in answered:
        answered.append(asked)
        p.type(QUESTION.search(asked).group(1), wait=0.5)
        trace.append(f"answered {asked[-50:]}")
        if len(found) > 1:  # a question after the boxes is the save
            break
        form = settle(p)
        continue
    at = box_at(p)
    if at[0] >= 23 or any(f["at"][:2] == at[:2] for f in found):
        trace.append(f"stopped at {at}")
        break
    probe = f"{7 + step % 3}{3100 + step * 37}"[: at[2] or 5]
    took = None
    for value in [probe, *borrow, ""]:
        earlier = settle(p)
        start = p.cursor()
        if start[0] != at[0] or not at[1] <= start[1] <= at[1] + (at[2] or 79):  # a message is open: Enter closes it
            p.press("Enter", wait=0.3)
            start = p.cursor()
        p.press("Home", *["Delete"] * 16, wait=0.01)
        try:
            p.type(re.sub(r"[^\w ]", "", value)[: at[2] or 79], wait=0.05)
        except (KeyError, ValueError):  # a letter this keyboard cannot type
            continue
        if p.cursor() == start and value:
            continue
        if p.cursor()[0] == at[0] and at[1] <= p.cursor()[1] <= at[1] + (at[2] or 79):
            p.press("Enter", wait=0.2)
        shown = settle(p)
        if any(a != b and REFUSED.search(a) for a, b in zip(shown, earlier)):  # it says no in words
            p.press("Enter", wait=0.3)
            continue
        if os.environ.get("LOUD"):
            print("     ", repr(value), start, "->", p.cursor(), shown[21:24])
        if box_at(p)[:2] != at[:2]:
            took = value
            break
    after = settle(p)
    found.append({"at": at, "label": label_left(form, at), "typed": took, "screen": after[at[0]].ljust(80)[at[1] : at[1] + (at[2] or 20)]})
    if took is None:
        trace.append(f"stuck at {at}")
        break
time.sleep(0.6)
trace.append(" / ".join(re.sub(r"\s+", " ", row).strip()[:60] for row in p.text()[-3:]))
if NAME in ("camera3", "alankar", "fluxo"):  # a list of choices with one bright choice: take the word that means yes, told by a person
    p.press(*(["Right", "Enter"] if NAME == "alankar" else ["Enter"]), wait=0.8)
p.press("Esc", "Esc", wait=0.5)
time.sleep(0.5)
new = tables(p.work)
p.stop()
for box in found:
    digits = re.sub(r"\W", "", box["typed"] or "")
    box["column"] = None
    for file, rows in new.items():
        if len(rows) > len(old[file]) and len(digits) >= 4:
            for column, value in rows[-1][1].items():
                if digits in re.sub(r"\W", "", value.decode("latin1")):
                    box["file"], box["column"] = file, column
grew = [f for f in new if len(new[f]) > len(old[f])]
print(f"{NAME}: {len(found)} boxes, {sum(b['column'] is not None for b in found)} with a column, new row in {grew or 'no file'}")
for b in found:
    print("  ", b["at"], repr(b["label"]), "typed", repr(b["typed"]), "->", b["column"])
print("  ", trace)
json.dump({"program": NAME, "madeBy": "find_boxes.py", "handChanges": 0, "boxes": found, "grew": grew, "trace": trace}, open(OUT, "w"), ensure_ascii=False, indent=1)

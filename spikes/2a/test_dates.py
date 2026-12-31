"""What the programs do with 2027 and with a year of two digits. test_dates.py <folder with the clean books>

Each program runs with its own clock on 15 January 2027 (the DOS command DATE, before it starts).
"""
import sys, time

sys.path[:0] = ["/s/2a", "/t"]
import people, shops
from old import Old

BOOKS = sys.argv[1]
DAY = "date 01/15/2027"
failed = []


def test(good, name, words):
    print("PASS" if good else "FAIL", f"{name}:", words, flush=True)
    failed.extend([] if good else [name])


def begin(program, book):
    s = shops.PROGRAMS[program]
    return Old(f"{BOOKS}/{book}", [DAY, *s["start"]], s["letters"], s["conf"])


def add(p, program, code, birthday, leave=()):
    who = {**getattr(people, program)(0), "birthday": birthday}
    if program == "camera3":
        who["number"] = code
    shops.open_form(p, program, code=code)
    for box in shops.BOXES[program]:
        if box in leave:
            p.press("Enter", wait=0.1)
        else:
            p.fill(shops.at(program, box), who[box])
    shops.save(p, program)


def last(p, program, column):
    return shops.rows(p, program)[-1][1][column].decode()


def sccv():
    p = begin("sccv", "sccv-1")
    add(p, "sccv", "700", "150155", leave=("today",))
    alone = last(p, "sccv", "DATCLI")
    p.press("Enter", wait=0.3)
    p.fill((8, 22, 5), "700")
    assert p.wait_for("Cliente ja cadastrado")
    p.type("A", wait=0.4)
    shown = p.box(shops.at("sccv", "today"))
    p.press(*["Enter"] * 11, wait=0.05)  # walk through every box and change nothing
    shops.save(p, "sccv")
    again = last(p, "sccv", "DATCLI")
    test((alone, shown, again) == ("20270115", "15/01/27", "20270115"), "date_2027_reopens_same", f"SCCV, box left alone: file {alone}, reopened {shown}, saved again {again}")
    add(p, "sccv", "701", "150155", leave=())  # people.sccv has an empty text here, so nothing is typed
    who = {}
    for code, year in (("702", "27"), ("703", "00"), ("704", "49"), ("705", "50"), ("706", "99")):
        add(p, "sccv", code, f"1501{year}", leave=("today",))
        who[year] = last(p, "sccv", "NASCLI")[:4]
    test(who == {"27": "1927", "00": "1900", "49": "1949", "50": "1950", "99": "1999"}, "century_flip", f"SCCV, typed years land in {who}. There is no flip: a typed year is always 19..")
    p.stop()


def camera3():
    p = begin("camera3", "camera3-2")
    who = {}
    for code, year in (("702", "27"), ("703", "00"), ("704", "49"), ("705", "50"), ("706", "99")):
        add(p, "camera3", code, f"1501{year}")
        who[year] = last(p, "camera3", "ANIV_SOCIO")[:4]
    test(who == {"27": "1927", "00": "1900", "49": "1949", "50": "1950", "99": "1999"}, "century_flip", f"Camera3, typed years land in {who}. There is no flip: a typed year is always 19..")
    p.stop()


def alankar():
    """The trip sheet, because the address book has no date at all."""
    p = begin("alankar", "alk-v")  # a clean book with one vehicle type, AMB
    assert p.wait_for("CONFIRMATORY")
    p.press("Enter", wait=0.6)
    for _ in range(4):
        if p.wait_for("not found", 0.4):
            p.press("Enter", wait=0.6)
    who = {}
    for number, day in enumerate((None, "150127", "150100", "150199"), 1):
        p.press("Insert", wait=0.5)
        p.type(str(number))
        p.press("Enter", wait=0.2)
        if day:
            p.type(day)
        else:
            p.press("Enter")
        time.sleep(0.2)
        for text in ("SAMPLE DRIVER", "TN-01-0001", "MISC", "SAMPLE, ANIL MANGO", "AMB", "1040"):
            p.type(text)
            p.press("Enter", wait=0.3)
        p.type("1400", wait=0.2)
        p.type("1000")
        p.press("Enter", wait=0.2)
        p.type("1000", wait=0.2)
        p.press(*["Enter"] * 6, wait=0.15)
        assert p.wait_for("type of travel"), p.show("no question")
        p.press("Enter", wait=0.4)
        assert p.wait_for("[Save]"), p.show("no save question")
        p.press("Right", "Enter", wait=0.5)
        if p.wait_for("not found", 0.6):  # the first bill makes ACCOUNTS.TRP
            p.press("Enter", wait=0.6)
    before = len(shops.rows(p, "alankar", "TRPSHEET.TRP"))
    p.press("Esc", wait=0.8)
    rows = [row for _, row in shops.rows(p, "alankar", "TRPSHEET.TRP")]
    print(f"    rows in the file before leaving the form: {before}, after leaving it: {len(rows)}")
    column = next(k for k, v in rows[1].items() if v == b"19270115" or v == b"20270115")
    for row, day in zip(rows, ("left alone", "27", "00", "99")):
        who[day] = row[column].decode()
    test(who == {"left alone": "20270115", "27": "19270115", "00": "19000115", "99": "19990115"}, "century_flip", f"Alankar trip sheet, column {column}: {who}")
    p.press("Enter", wait=0.8)
    p.press("Home", wait=0.3)
    shown = p.box((6, 61, 8))
    test(shown == "15/01/27", "date_2027_reopens_same", f"Alankar trip sheet, date box left alone: reopened {shown}")
    p.stop()


for program in sys.argv[2:] or ["sccv", "camera3", "alankar"]:
    globals()[program]()
print("failed:", failed or "none")

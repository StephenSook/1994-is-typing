"""Make the clean starting book of the DH cash register. make_dhpos.py <program folder> <sample store folder> <out folder>

1. A new register is made with the program's own POSCONFG: shop "SAMPLE SHOP", a stock table of 2,000 lines, inventory on.
   Nothing is taken from the maker's KEYSHOP.POS and KEYSHOP.REC: they hold first names, an address and a phone number.
2. The stock table and its index come from the maker's sample store. They hold 711 things (keys, tags, batteries), no people.
3. Categories and 22 invented things are typed in through the program.
Runs in the container, because it runs the old program.
"""
import os, shutil, sys, time

sys.path[:0] = ["/s/2a", os.path.dirname(os.path.abspath(__file__))]
import shops
from old import Old, only_plain_files

PROGRAM, STORE, OUT = sys.argv[1:4]
KEEP = [n for n in sorted(os.listdir(PROGRAM)) if n.upper().endswith((".EXE", ".BAT")) or n == "POLE.DAT"]
SIZE = "2"  # 1,000 lines hold only 24 more than the sample store has. Near the end of the list the empty line is no longer on row 4
CATEGORIES = ("GENERAL", "KITCHEN", "GIFTS", "TOYS", "PAPER")  # a thing with no category gets the first one
THINGS = ["TEA CUP", "MILK JUG", "SOUP BOWL", "BREAD KNIFE", "WOODEN SPOON", "SALT SHAKER", "CANDLE, WHITE", "PHOTO FRAME", "KEY RING, BLUE", "GIFT BOX 10X10",
          "RIBBON, RED", "TOY TRAIN", "PUZZLE 100 PCS", "TEDDY BEAR", "SPINNING TOP", "KITE", "NOTEBOOK A5", "PENCIL HB", "ENVELOPES 25", "PAPER BAG", "CALENDAR", "LAMP SHADE"]


def item(i):
    """Thing number i. Every description starts with SAMPLE."""
    return {"stock": str(900001 + i), "description": f"SAMPLE {THINGS[i]}", "tax": "0", "price": f"{(195 + 137 * i) / 100:.2f}", "sale": "0.00" if i % 3 else f"{(150 + 137 * i) / 100:.2f}",
            "category": str(1 + min(i // 6, 3)), "inventory": str(4 + i)}


def go_to(p, help_line):
    """It throws away keys that come while it draws, so read the help line instead of counting."""
    for _ in range(50):
        if p.wait_for(help_line, 0.15):
            break
        p.press("Down", wait=0.05)
    p.press("Tab", wait=0.8)


def printer(p):
    """Print receipts, without page ends, to its own FILE: port. It writes them to WLSDFKJN.DRY in its folder."""
    go_to(p, "Choose printer type")
    p.press("Enter", wait=0.8)
    assert p.wait_for("Print receipts on a printer")
    p.press("Tab", wait=0.3)
    p.press("Down", wait=0.3)
    p.press("Tab", wait=0.3)
    p.press("F5", wait=0.8)
    for _ in range(6):
        if p.wait_for("FILE: - USE PORT", 0.3):
            break
        p.press("Tab", wait=0.2)
    p.press("Esc", wait=0.6)
    assert p.wait_for("FILE PRINTING REQUIRES")
    p.press("Enter", wait=0.6)
    assert p.wait_for("CURRENTLY = FILE:")
    print("printer:", p.text()[0].strip("║ "), "|", p.text()[1].strip("║ "))
    p.press("Esc", wait=0.8)
    if not p.wait_for("Exit program", 1.5):  # a page of advice about printers comes first
        p.press("Enter", wait=0.8)
    assert p.wait_for("Exit program"), p.show("not the list of settings")


def new_register(folder):
    p = Old(folder, ["POSCONFG.EXE"], 437, {"keyboard_layout": "us"})
    for words in ("Press any key", "[ENTER] to start"):
        assert p.wait_for(words), words
        p.press("Enter", wait=0.4)
    assert p.wait_for("OPENING NEW FILE")
    p.type("KEYSHOP")
    p.press("Enter", "Enter", wait=0.3)
    p.type("SAMPLE SHOP")
    p.press("Tab")
    assert p.wait_for("minimal mode")
    p.type("1", wait=0.3)
    while not p.wait_for("Category List", 1.2):  # five pages about free software, one of them with a home address: never film them
        p.press("Enter", wait=0.3)
    printer(p)
    go_to(p, "Setting up a stock table")
    assert p.wait_for("Maximum number of different items"), p.show("not the stock table page")
    p.type(SIZE, wait=0.2)
    p.press("Down", "Down", "Tab", wait=0.3)
    assert "YES Do you wish to track your inventory" in p.text()[8], p.show("inventory is not on")
    p.press("Esc", wait=0.6)
    assert p.wait_for("Exit program")
    p.press("F1", wait=1)
    p.stop()
    return p.work


if __name__ == "__main__":
    only_plain_files(PROGRAM)
    os.makedirs("/tmp/clean")
    for name in KEEP:
        shutil.copyfile(f"{PROGRAM}/{name}", f"/tmp/clean/{name}")
    made = new_register("/tmp/clean")
    print("new register:", {n: os.path.getsize(f"{made}/{n}") for n in sorted(os.listdir(made)) if n not in KEEP})
    for name in os.listdir(made):
        if name not in KEEP:
            shutil.copyfile(f"{made}/{name}", f"/tmp/clean/{name}")
    # The maker's 1,000 lines go in the place of our first 1,000 empty ones. Our own first record stays: its byte 8 says how long
    # the list is (11 for 1,000 lines, 12 for 2,000), and with the wrong number the program cuts the list.
    for name, first, line in (("KEYSHOP.TBL", 120, 120), ("KEYSHOP.IDX", 0, 1)):
        ours, theirs = open(f"/tmp/clean/{name}", "rb").read(), open(f"{STORE}/{name}", "rb").read()
        end = first + 1000 * line
        open(f"/tmp/clean/{name}", "wb").write(ours[:first] + theirs[first:end] + ours[end:])

    p = Old("/tmp/clean", ["POS.EXE"], 437, {"keyboard_layout": "us"}, work="/tmp/c2")
    shops.maintenance(p, "4", "Merchandise Categories")
    for name in CATEGORIES:
        p.type(name)
        p.press("Enter", wait=0.3)
    p.press("Esc", wait=0.5)
    for i in range(22):
        t = time.time()
        shops.open_form(p, "dhpos")
        thing = item(i)
        for box in shops.BOXES["dhpos"]:
            shops.fill_cell(p, box, thing.get(box, ""))
        shops.save(p, "dhpos")
        print(i + 1, thing["description"], f"{time.time() - t:.1f} s", flush=True)
    p.type("7", wait=0.5)  # leave as its manual says: 7, then "3. Exit program. No print. No erase."
    p.press("Enter", wait=0.5)
    assert p.wait_for("No print. No erase")
    p.type("3", wait=0.5)
    p.press("Enter", wait=2)
    print("left the program:", any("C:\\>" in row for row in p.text()))
    p.stop()
    shutil.copytree(p.work, OUT)
    print("made", OUT, sorted(set(os.listdir(OUT)) - set(KEEP)))

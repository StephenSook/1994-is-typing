"""Make the clean starting book of one program. make_book.py <program> <original folder> <out folder>

1. Copy the program's folder. Replace every table by an empty one and leave the indexes out.
2. Start the old program on that copy. It makes its own indexes again.
3. Type the 22 invented records in, one by one, through the program's own form.
Runs in the container, because it runs the old program.
"""
import os, shutil, sys, time

sys.path[:0] = ["/s/2a", os.path.dirname(os.path.abspath(__file__))]
import dbf, people, shops
from old import Old, only_plain_files

NAME, ORIGINAL, OUT = sys.argv[1:4]
# What a clean folder holds. Everything else in the original folder stays out: old indexes, notes, editor files.
KEEP = {
    "sccv": ["SCCV.EXE"],
    "camera3": ["CAM3.EXE", "CAM3.HLP", "CAM3.PIC", "CAM3.CFG", "GENERO_F.DBF", "PRECOS.DBF"],  # its settings, film kinds and prices name nobody
    "alankar": ["ALANKAR.EXE", "COLORS.DBF", "FARES.TXT", "FORMAT.TXT"],
}[NAME]
EMPTY = NAME != "alankar"  # Alankar makes its own empty tables


def clean_folder(to):
    only_plain_files(ORIGINAL)
    os.makedirs(to)
    for name in sorted(os.listdir(ORIGINAL)):
        path = f"{ORIGINAL}/{name}"
        if name in KEEP:
            raw = open(path, "rb").read()
            if name.endswith(".TXT") and b"\r\n" not in raw:  # GitHub kept the lines without CR, and then the program finds no fares
                raw = raw.replace(b"\n", b"\r\n")
            open(f"{to}/{name}", "wb").write(raw)
        elif EMPTY and name.endswith(".DBF"):
            open(f"{to}/{name}", "wb").write(dbf.emptied(open(path, "rb").read()))
        elif EMPTY and name.endswith((".DBT", ".FPT")):  # long notes: one first block that says "the next free block is 1"
            open(f"{to}/{name}", "wb").write(b"\1" + bytes(511))
    if NAME == "alankar":  # the original letterhead holds a real address; the program's own HEADER MODIFY edits this same file
        open(f"{to}/HEADER.TXT", "wb").write("\r\n".join(HEADER).encode() + b"\r\n")


HEADER = ["                         SAMPLE TRAVELS", "                    Cars for hire, day and night", "                10 Example Road, Sample Nagar, Chennai", "                          Phone: 044-5550100", "", "_" * 70]


def add(p, i):
    person = getattr(people, NAME)(i)
    shops.open_form(p, NAME, code=str(i + 1))
    for box in shops.BOXES[NAME]:
        p.fill(shops.at(NAME, box), person[box])
    shops.save(p, NAME)


if __name__ == "__main__":
    clean_folder("/tmp/clean")
    if sys.argv[4:] == ["empty"]:
        shutil.copytree("/tmp/clean", OUT)
        raise SystemExit
    print("empty folder:", " ".join(sorted(os.listdir("/tmp/clean"))))
    spec = shops.PROGRAMS[NAME]
    p = Old("/tmp/clean", spec["start"], spec["letters"], spec["conf"])
    for i in range(22):
        t = time.time()
        try:
            add(p, i)
        except Exception:
            p.show(f"stopped at record {i + 1}")
            raise
        print(i + 1, f"{time.time() - t:.1f} s", flush=True)
    time.sleep(0.5)
    p.stop()
    shutil.copytree(p.work, OUT)
    for deleted, row in shops.rows(p, NAME)[:2]:
        print(deleted, row)
    print(len(shops.rows(p, NAME)), "rows")

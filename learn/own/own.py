"""Runs the learner on the small old programs of our own, `club.asm` and `boats.asm`. Everything in them is made up, so their results are
for work on the learner and say nothing about a program of a shop.

    python3 -B learn/own/own.py club|boats <folder outside the repo>

It needs Docker and an image with nasm. NASM names that image.
"""
import json, os, pathlib, struct, subprocess, sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from out import PLAIN

COLUMNS = [("NAME", 15), ("NUMBER", 9), ("TOWN", 12)]
ROWS = [("Sample One", "10-20-301", "Exampleton"), ("Sample Two", "10-20-302", "Testville")]
# The file of the boats: texts with their length in front, and numbers in bytes.
BOAT = [("CODE", 3, "text"), ("NAME", 21, "text-len"), ("OWNER", 21, "text-len"), ("TOWN", 21, "text-len"), ("SINCE", 8, "text"), ("BERTH", 2, "i16-le"), ("CREW", 1, "u8"), ("PAID", 1, "text")]
BOATS = [("SAM", "Sample Boat", "Sample One", "Exampleton", "12-05-91", 14, 3, "Y"), ("TES", "Test Boat", "Sample Two", "Testville", "03-11-88", 220, 5, "N")]


def club():
    """A dBase file with two members that do not exist."""
    size = 1 + sum(n for _, n in COLUMNS)
    head = struct.pack("<4BIHH20x", 3, 95, 1, 2, len(ROWS), 32 + 32 * len(COLUMNS) + 1, size)
    head += b"".join(struct.pack("<11sc4xB15x", name.encode(), b"C", n) for name, n in COLUMNS) + b"\r"
    return head + b"".join(b" " + b"".join(v.encode().ljust(n) for v, (_, n) in zip(row, COLUMNS)) for row in ROWS) + b"\x1a"


def boats():
    def cell(v, n, kind):
        if kind == "text":
            return v.encode().ljust(n)
        return bytes([len(v)]) + v.encode().ljust(n - 1, b"\0") if kind == "text-len" else v.to_bytes(n, "little")

    return b"".join(cell(v, n, kind) for row in BOATS for v, (_, n, kind) in zip(row, BOAT))


def layout():
    columns, at = [], 0
    for name, n, kind in BOAT:
        columns.append(dict(name=name, at=at, len=n, type=kind))
        at += n
    return [dict(file="BOATS.DAT", reader="fixed", keyColumn="CODE", layout=dict(recordBytes=at, headerBytes=0, columns=columns))]


def build(name, to):
    to.mkdir(parents=True, exist_ok=True)
    made = subprocess.run(["docker", "run", "--rm", "-i", "--network", "none", "--cap-drop", "ALL", os.environ.get("NASM", "1994-nasm:latest"),
                           "sh", "-c", "cat >/tmp/a.asm && nasm -f bin -o /tmp/a.com /tmp/a.asm && cat /tmp/a.com"], input=(HERE / f"{name}.asm").read_bytes(), capture_output=True)
    if made.returncode:
        PLAIN.stop(made.stderr.decode())
    PLAIN.exact(to / f"{name.upper()}.COM", made.stdout)
    PLAIN.exact(to / ("CLUB.DBF" if name == "club" else "BOATS.DAT"), club() if name == "club" else boats())


def main():
    name, top = sys.argv[1], pathlib.Path(sys.argv[2]).resolve()
    build(name, top / name)
    if name == "club":
        way = ["--menu", "Enter", "--show", "Down", "Enter", "={last-name}", "Enter"]
    else:
        PLAIN.write(top / "layout.json", layout())
        way = ["--menu", "=1", "--show", "=2", "={code}", "Enter", "--layout", top / "layout.json"]
    sys.exit(subprocess.run([HERE.parents[1] / "scripts/learn", top / name, "--run", f"{name.upper()}.COM", *way, "--out", top / "out", "--work", top, *sys.argv[3:]]).returncode)


if __name__ == "__main__":
    main()

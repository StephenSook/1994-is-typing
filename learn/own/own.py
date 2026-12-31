"""Runs the learner on the small old program of our own, `club.asm`. Everything in it is made up, so its results are for work on the
learner and say nothing about a program of a shop.

    python3 -B learn/own/own.py <folder outside the repo>

It needs Docker and an image with nasm. NASM names that image.
"""
import os, pathlib, struct, subprocess, sys

HERE = pathlib.Path(__file__).resolve().parent
COLUMNS = [("NAME", 15), ("NUMBER", 9), ("TOWN", 12)]
ROWS = [("Sample One", "10-20-301", "Exampleton"), ("Sample Two", "10-20-302", "Testville")]


def book():
    """A dBase file with two members that do not exist."""
    size = 1 + sum(n for _, n in COLUMNS)
    head = struct.pack("<4BIHH20x", 3, 95, 1, 2, len(ROWS), 32 + 32 * len(COLUMNS) + 1, size)
    head += b"".join(struct.pack("<11sc4xB15x", name.encode(), b"C", n) for name, n in COLUMNS) + b"\r"
    return head + b"".join(b" " + b"".join(v.encode().ljust(n) for v, (_, n) in zip(row, COLUMNS)) for row in ROWS) + b"\x1a"


def build(to):
    to.mkdir(parents=True, exist_ok=True)
    made = subprocess.run(["docker", "run", "--rm", "-i", "--network", "none", "--cap-drop", "ALL", os.environ.get("NASM", "1994-nasm:latest"),
                           "sh", "-c", "cat >/tmp/a.asm && nasm -f bin -o /tmp/a.com /tmp/a.asm && cat /tmp/a.com"], input=(HERE / "club.asm").read_bytes(), capture_output=True)
    if made.returncode:
        sys.exit(made.stderr.decode())
    (to / "CLUB.COM").write_bytes(made.stdout)
    (to / "CLUB.DBF").write_bytes(book())


def main():
    top = pathlib.Path(sys.argv[1]).resolve()
    build(top / "club")
    sys.exit(subprocess.run([HERE.parents[1] / "scripts/learn", top / "club", "--run", "CLUB.COM", "--menu", "Enter", "--show", "Down", "Enter", "={last-name}", "Enter",
                             "--out", top / "out", "--work", top]).returncode)


if __name__ == "__main__":
    main()

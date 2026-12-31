#!/usr/bin/env python3
"""A test that cannot fail proves nothing. This breaks one rule at a time in a copy of the migrations and runs the tests.

Each line of bend.txt is: a piece of a migration => what stands there instead. A run in which every test still passes is a hole.
  tests/sql/run.sh --bend          all of them
  tests/sql/run.sh --bend fence    only the lines with this word
"""
import concurrent.futures as cf, os, pathlib, shutil, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent


def bent(line):
    old, new = (x.strip() for x in line.split(" => "))
    new = "" if new == "(nothing)" else new
    with tempfile.TemporaryDirectory(prefix="bend94.") as d:
        folder = pathlib.Path(d) / "m"
        shutil.copytree(ROOT / "migrations", folder)
        hits = [f for f in sorted(folder.iterdir()) if old in f.read_text(encoding="utf-8")]
        if len(hits) != 1 or hits[0].read_text(encoding="utf-8").count(old) != 1:
            return line, "BAD LINE: it has to stand in one place"
        hits[0].write_text(hits[0].read_text(encoding="utf-8").replace(old, new), encoding="utf-8")
        r = subprocess.run([sys.executable, "-B", str(HERE / "run.py")], env={**os.environ, "BENT_MIGRATIONS": str(folder)}, capture_output=True, text=True)
    names = [x.split(".")[-1] for x in r.stdout.splitlines() if x.startswith("not ok")]
    if r.returncode == 0:
        return line, "HOLE: every test still passes"
    # A migration that does not load says nothing about the tests.
    return line, "noticed by " + ", ".join(sorted(names)[:4]) if names else "BAD LINE: " + (r.stdout + r.stderr).strip()[-300:]


lines = [x for x in (HERE / "bend.txt").read_text(encoding="utf-8").splitlines() if " => " in x and not x.startswith("#")]
lines = [x for x in lines if not sys.argv[1:] or any(w in x for w in sys.argv[1:])]
with cf.ThreadPoolExecutor(3) as pool:
    results = list(pool.map(bent, lines))
holes = [r for r in results if not r[1].startswith("noticed")]
for line, what in results:
    print(("ok   " if what.startswith("noticed") else "HOLE ") + line[:110] + "\n       " + what)
print(f"{len(results) - len(holes)} of {len(results)} broken rules were noticed")
sys.exit(1 if holes or not results else 0)

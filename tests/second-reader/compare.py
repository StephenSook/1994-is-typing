"""Compare every live cell, row position, key, tombstone and file decision."""

import json
import os
import subprocess
import sys
from collections import Counter
from itertools import chain
from time import monotonic

sys.dont_write_bytecode = True

import reader
from cases import PROGRAMS, samples
from generate import generated, witnesses

REGISTER, = json.loads((PROGRAMS / "dhpos/manifest.json").read_text())["tables"]
COMMAND = ["rustup", "run", "stable", "cargo", "run", "--locked", "--quiet", "-p", "dbf", "--example", "dump"]


def rust_input(case):
    spec = REGISTER if case.key == "STOCK" else dict(reader="dbf", file="DATA.DBF", keyColumn=case.key)
    line = f"{case.page} {len(case.data)} {len(case.memo)} {case.extension} {json.dumps(spec)}\n"
    return line.encode() + case.data + case.memo


def python_read(case):
    try:
        if case.key == "STOCK":
            if len(case.data) != 2001 * 120 or not case.data.startswith(b"VERSION"):
                raise ValueError("stock book")
            rows = reader.stock(case.data, case.page)
        else:
            rows = reader.dbf(case.data, case.memo, case.page)
    except ValueError as e:
        return {"error": str(e)}
    return [None if row is None else [n, row[case.key], row] for n, row in enumerate(rows, 1)]


def heading_only(name, left, right):
    # Only these headings have no tax choice. Check every other cell as usual.
    slots = {"dhpos/KEYSHOP.TBL": (553, 765), "heading": (1,)}.get(name)
    if not slots or not isinstance(right, list):
        return False
    expected = left.copy()
    for slot in slots:
        number, key, values = left[slot - 1]
        if values.get("TAX") != "\0" or values.get("PRICE") != "":
            return False
        expected[slot - 1] = [number, key, {k: v for k, v in values.items() if k != "TAX"}]
    return right == expected


def judge(case, left, right):
    if isinstance(left, list) != case.valid:
        return "unexpected"
    if case.name == "fluxo/IMPRESS.DBF":
        if left != {"error": "delete flag"} or right != {"error": "BadHeader", "at": 305}:
            return "unexpected"
    if case.iv_text is not None and left != [[1, case.iv_text, {case.key: case.iv_text}]]:
        return "unexpected"
    if left == right or (isinstance(left, dict) and isinstance(right, dict) and right.get("error")):
        return "agree"
    if heading_only(case.name, left, right):
        return "heading"
    if case.name == "yes" and left == [[1, "T", {case.key: "T"}]] and right == [[1, "Y", {case.key: "Y"}]]:
        return "yes"
    if case.name == "memo-version" and case.rust_value is None and right == []:
        return "memo-version"
    if case.rust_value is not None and right == [[1, case.rust_value, {case.key: case.rust_value}]]:
        return case.name
    if case.name == "iv" and right == {"error": "BadHeader", "at": 0}:
        return "iv"
    return "unexpected"


def first(left, right):
    if isinstance(left, list) and isinstance(right, list):
        for a, b in zip(left, right):
            if a != b:
                return repr(a)[:320], repr(b)[:320]
        return len(left), len(right)
    return repr(left)[:180], repr(right)[:180]


def run(books, strict=False):
    start = monotonic()
    books = list(books)
    if not books:
        raise ValueError("empty run")
    result = subprocess.run(COMMAND, cwd=PROGRAMS.parent, env=dict(os.environ, CARGO_BUILD_JOBS="3"),
                            input=b"".join(map(rust_input, books)), stdout=subprocess.PIPE,
                            timeout=110, check=True)
    counts = Counter()
    for i, (book, line) in enumerate(zip(books, result.stdout.splitlines(), strict=True)):
        left, right = python_read(book), json.loads(line)
        outcome = judge(book, left, right)
        counts[outcome] += 1
        if outcome == "unexpected" and counts[outcome] <= 5:
            print("FAIL", i, book.name, book.key, "Python, Rust", first(left, right))
    print(f"{len(books)} compared in {monotonic() - start:.2f}s", dict(counts))
    if len(books) != counts["agree"]:
        print(len(books) - counts["agree"], "differences. See tests/second-reader/README.md")
    return int(bool(counts["unexpected"]) or (strict and counts["agree"] != len(books)))


if __name__ == "__main__":
    seed = int(os.getenv("SEED", "1994"))
    count = int(os.getenv("FILES", "20000"))
    if count < 1:
        raise ValueError("FILES must be positive")
    real, small = list(samples()), list(witnesses())
    if len(real) < 41:
        raise ValueError("missing sample tables")
    print(f"SEED={seed} FILES={count} samples={len(real)} witnesses={len(small)}")
    made = list(generated(seed, count))
    if len(made) != count or len({case.data for case in made}) != count:
        raise ValueError("missing or duplicate generated tables")
    sys.exit(run(chain(real, small, made), "--strict" in sys.argv))

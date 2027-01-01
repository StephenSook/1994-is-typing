#!/usr/bin/env python3
"""A test that cannot fail proves nothing. This breaks one rule at a time in a copy of the migrations and runs the tests.

Each line of bend.txt is: a piece of a migration => what stands there instead. A run in which every test still passes is a hole.
A line that starts with @races is about calls at the same moment, so the tests with real connections run for it.
  tests/sql/run.sh --bend          all of them
  tests/sql/run.sh --bend fence    only the lines with this word
"""
import concurrent.futures as cf, re, sys

import races, run


def bent(pg, n, line):
    old, new = (x.strip() for x in line.removeprefix("@races ").split(" => "))
    new = "" if new == "(nothing)" else new
    texts = [f.read_text(encoding="utf-8") for f in run.migrations()]
    # Lines may end anywhere in the migration.
    old = re.compile(r"\s+".join(re.escape(x) for x in old.split()))
    # A function can come back whole in a later migration. Only its newest text counts.
    last = max((i for i, t in enumerate(texts) if old.search(t)), default=None)
    if last is None or len(old.findall(texts[last])) != 1:
        return line, "BAD LINE: it has to stand in one place"
    texts[last] = old.sub(lambda _: new, texts[last])
    db = f"bent_{n}"
    pg.run("createdb", "-U", "postgres", "-T", "blank", "-O", run.OWNER, db)
    try:
        pg.sql(db, "-1", "-f", "-", user=run.OWNER, stdin="\n".join(texts))
        run.tools(pg, db)
    except SystemExit as e:
        return line, "BAD LINE: it does not load. " + str(e)[-300:]
    failed = []
    if line.startswith("@races "):
        failed = [k for k, ok in races.run(pg, db)[1].items() if not ok]
    else:
        for f in sorted((run.HERE / "cases").glob("*.sql")):
            _, names, ok, why = run.case(pg, f, db)
            failed += [k for k, v in names.items() if not v] or ([] if ok else [f"{f.stem}: {why[-200:]}"])
            pg.sql(db, "-c", "set client_min_messages = warning", "-c", "drop schema cases cascade", "-c", "create schema cases")
            if failed:
                break
    pg.run("dropdb", "-U", "postgres", db)
    return line, "noticed by " + ", ".join(failed[:4]) if failed else "HOLE: every test still passes"


def main():
    lines = [x for x in (run.HERE / "bend.txt").read_text(encoding="utf-8").splitlines() if " => " in x and not x.startswith("#")]
    lines = [x for x in lines if not sys.argv[1:] or any(w in x for w in sys.argv[1:])]
    with run.Server() as pg:
        run.platform(pg, "blank")
        pg.sql("blank", "-c", "create schema tap", "-c", "create extension pgtap schema tap")
        with cf.ThreadPoolExecutor(4) as pool:
            results = list(pool.map(lambda x: bent(pg, *x), enumerate(lines)))
    holes = [r for r in results if not r[1].startswith("noticed")]
    for line, what in results:
        print(("ok   " if what.startswith("noticed") else "HOLE ") + line[:110] + "\n       " + what)
    print(f"{len(results) - len(holes)} of {len(results)} broken rules were noticed")
    sys.exit(1 if holes or not results else 0)


main()

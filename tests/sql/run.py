#!/usr/bin/env python3
"""Every migration up, down and up again, then every test, in a database that is thrown away.

  tests/sql/run.sh               everything
  tests/sql/run.sh claim publish only the case files whose name holds one of these words
  tests/sql/run.sh --all-names   also fails while a test that docs/plan/TASKS.md names is missing
  tests/sql/run.sh --deployed    after a deploy: writes down what is applied now, so that nobody can edit it any more
  tests/sql/run.sh --bend        breaks one rule after the other, and fails when no test notices. See bend.py

It starts its own PostgreSQL in a temporary folder, without a network port, and never touches one that runs already.
The migrations run as a plain owner and not as a superuser, because that is how Amplify runs them.
"""
import concurrent.futures as cf, difflib, hashlib, json, os, pathlib, re, shutil, subprocess, sys, tempfile

import races

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OWNER, BASE = "amplify_admin", "base"
FOLDER = ROOT / "migrations"
NAME = re.compile(r"^\d{14}_[a-z0-9_]+\.sql$")


def postgres_bin():
    for d in [os.environ.get("PG_BIN"), "/opt/homebrew/opt/postgresql@17/bin", "/usr/lib/postgresql/17/bin", "/usr/local/opt/postgresql@17/bin"]:
        if d and (pathlib.Path(d) / "initdb").exists():
            return pathlib.Path(d)
    found = shutil.which("initdb")
    if found:
        return pathlib.Path(found).parent
    sys.exit("PostgreSQL 17 is not here. Install it, or set PG_BIN to its bin folder.")


class Server:
    """One PostgreSQL of our own, for as long as the tests run."""

    def __init__(self):
        self.bin, self.dir = postgres_bin(), pathlib.Path(tempfile.mkdtemp(prefix="sql94."))
        self.env = {**os.environ, "PGHOST": str(self.dir), "PGPORT": "5432", "PGOPTIONS": "", "PGCLIENTENCODING": "UTF8"}

    def __enter__(self):
        self.run("initdb", "-D", self.dir / "data", "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C", "--no-sync")
        flags = f"-c listen_addresses='' -k {self.dir} -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c shared_buffers=32MB"
        self.run("pg_ctl", "-D", self.dir / "data", "-w", "-l", self.dir / "log", "-o", flags, "start")
        return self

    def __exit__(self, *_):
        subprocess.run([self.bin / "pg_ctl", "-D", self.dir / "data", "-m", "immediate", "stop"], capture_output=True)
        shutil.rmtree(self.dir, ignore_errors=True)

    def run(self, tool, *args, stdin=None):
        r = subprocess.run([self.bin / tool, *map(str, args)], env=self.env, input=stdin, capture_output=True, text=True)
        if r.returncode:
            raise SystemExit(f"{tool} {' '.join(map(str, args))[:200]}\n{r.stdout[-1500:]}{r.stderr[-3000:]}")
        return r.stdout

    def sql(self, db, *args, user="postgres", stdin=None):
        return self.run("psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-U", user, "-d", db, *args, stdin=stdin)

    def shape(self, db):
        """The whole schema as text. The two random words that newer versions of pg_dump print are taken out."""
        text = self.run("pg_dump", "--schema-only", "-U", "postgres", "-d", db)
        return re.sub(r"^\\(un)?restrict .*$", "", text, flags=re.M)


def migrations():
    files = sorted(FOLDER.iterdir())
    bad = [f.name for f in files if not NAME.match(f.name)]
    if bad:
        sys.exit(f"not a name that Amplify takes: {', '.join(bad)}")
    stamps = [f.name[:14] for f in files]
    if len(set(stamps)) != len(stamps):
        sys.exit("two migrations have the same time in their name")
    # What a database has applied may never change, and a new file has to sort after it. Amplify refuses the deploy otherwise.
    done = [x.split() for x in (HERE / "deployed.txt").read_text(encoding="utf-8").splitlines() if x and not x.startswith("#")]
    for sha, name in done:
        if not (FOLDER / name).exists() or hashlib.sha256((FOLDER / name).read_bytes()).hexdigest() != sha:
            sys.exit(f"{name} is deployed already and has changed since. Take that back and write a new migration")
    if [f.name for f in files[:len(done)]] != [name for _, name in done]:
        sys.exit("a new migration sorts before one that is deployed. Give it a later time")
    without = [f.name for f in files if not (HERE / "down" / f.name).exists()]
    extra = {f.name for f in (HERE / "down").glob("*.sql")} - {f.name for f in files}
    if without or extra:
        sys.exit(f"no down file for: {without}. Down file without a migration: {sorted(extra)}")
    return files


def up_down_up(pg, files):
    """Each down file has to give back exactly the schema from before its migration."""
    shapes = [pg.shape(BASE)]
    for f in files:
        pg.sql(BASE, "-1", "-f", f, user=OWNER)
        shapes.append(pg.shape(BASE))
    for n, f in reversed(list(enumerate(files))):
        pg.sql(BASE, "-1", "-f", HERE / "down" / f.name, user=OWNER)
        now = pg.shape(BASE)
        if now != shapes[n]:
            lines = difflib.unified_diff(shapes[n].split("\n"), now.split("\n"), "before", "after", n=2, lineterm="")
            sys.exit(f"down/{f.name} leaves something behind, or takes too much\n" + "\n".join(list(lines)[:60]))
    for f in files:
        pg.sql(BASE, "-1", "-f", f, user=OWNER)
    if pg.shape(BASE) != shapes[-1]:
        sys.exit("the second time up gives another schema")
    print(f"migrations: {len(files)} up, down and up again")


def lit(value):
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    return "'" + text.replace("'", "''") + "'"


def fixtures():
    """The real form and map of SCCV. The tests must not run on a form that is easier than the real one."""
    p = ROOT / "programs" / "sccv"
    given = {k: json.loads((p / f).read_text(encoding="utf-8")) for k, f in {"manifest": "manifest.json", "form": "form.json", "map": "map.json"}.items()}
    # Until the forms on `main` say it themselves: which file they change, who finds the key, and what nobody is asked for.
    given["form"] = {"file": given["map"]["file"], "rowKey": {"box": "code", "picked": True}, **given["form"]}
    for field in given["form"]["fields"]:
        if field["key"] == "group":
            field.setdefault("fixed", "N")
    return "\n".join(f"insert into t.given values ({lit(k)}, {lit(v)}::jsonb);" for k, v in given.items())


def platform(pg, db):
    """An empty database with what Amplify brings."""
    pg.sql("postgres", "-f", HERE / "platform.sql")
    pg.run("createdb", "-U", "postgres", "-O", OWNER, db)
    pg.sql(db, "-f", HERE / "platform_db.sql")


def tools(pg, db):
    pg.sql(db, "-f", HERE / "helpers.sql")
    pg.sql(db, "-1", "-f", "-", stdin=fixtures())


def case(pg, f, db=None):
    """One file of tests. pgTAP takes back what each test did, so a file may also run in a database that others use."""
    if not db:
        db = "case_" + f.stem
        pg.run("createdb", "-U", "postgres", "-T", BASE, db)
    r = subprocess.run([pg.bin / "psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", db, "-f", f,
                        "-c", "select * from tap.runtests('cases'::name, '.')"], env=pg.env, capture_output=True, text=True)
    lines = r.stdout.split("\n")
    names = {m[2]: m[1] == "ok" for m in (re.match(r"^(ok|not ok) \d+ - cases\.(\w+)", x) for x in lines) if m}
    ok = r.returncode == 0 and bool(names) and all(names.values()) and re.search(rf"^1\.\.{len(names)}$", r.stdout, re.M)
    # Only the lines that explain a failure.
    noise = re.compile(r"Subtest|CONTEXT:|_runner\(|\"runtests\"|private\.refuse\(|Looks like|^# Failed test")
    why = "" if ok else "\n".join(x for x in lines if re.match(r"^\s*(not ok|#)", x) and not noise.search(x))[:9000] + r.stderr[-3000:]
    return f.name, names, bool(ok), why


def named_in_plan():
    text = (ROOT / "docs" / "plan" / "TASKS.md").read_text(encoding="utf-8")
    part = text.split("### Task 5:", 1)[1].split("\n### ", 1)[0].split("- [ ] Tests:", 1)[1]
    return re.findall(r"`([a-z0-9_]+)`", part)


def main():
    if "--bend" in sys.argv:
        os.execv(sys.executable, [sys.executable, "-B", str(HERE / "bend.py"), *[a for a in sys.argv[1:] if a != "--bend"]])
    if "--deployed" in sys.argv:
        head = "# sha256 and name of each migration that a database on AWS has applied. Written by tests/sql/run.sh --deployed\n"
        (HERE / "deployed.txt").write_text(head + "".join(f"{hashlib.sha256(f.read_bytes()).hexdigest()} {f.name}\n" for f in migrations()), encoding="utf-8")
        return
    words = [a for a in sys.argv[1:] if not a.startswith("--")]
    files, cases = migrations(), sorted((HERE / "cases").glob("*.sql"))
    cases = [c for c in cases if not words or any(w in c.stem for w in words)]
    with Server() as pg:
        platform(pg, BASE)
        up_down_up(pg, files)
        pg.sql(BASE, "-c", "create schema tap", "-c", "create extension pgtap schema tap")
        tools(pg, BASE)
        with cf.ThreadPoolExecutor(4) as pool:
            results = list(pool.map(lambda f: case(pg, f), cases))
        # After the others, because they are about time.
        if not words or any(w in "races" for w in words):
            results.append(races.run(pg))
    done, bad = {}, 0
    for name, names, ok, why in results:
        print(f"{'ok ' if ok else 'BAD'} {name:<24} {sum(names.values())} of {len(names)}")
        done |= names
        if not ok:
            bad += 1
            print(why)
    plan = named_in_plan()
    missing = [n for n in plan if not done.get(n)]
    print(f"{sum(done.values())} tests passed. Of the {len(plan)} that the plan names, {len(plan) - len(missing)} pass here.")
    if missing and not words:
        print("not there yet: " + ", ".join(missing))
    sys.exit(1 if bad or not results or ("--all-names" in sys.argv and missing) else 0)


if __name__ == "__main__":
    main()

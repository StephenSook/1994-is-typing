#!/usr/bin/env python3
"""Fast checks on what we publish. CI runs them on every push.

  python3 scripts/guards.py            every tracked and new file, plus the commit history
  python3 scripts/guards.py --staged   only what is about to be committed
  python3 scripts/guards.py --selftest shows that each check can fail
"""
import hashlib, json, pathlib, re, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEXT = {".md", ".ts", ".tsx", ".js", ".mjs", ".css", ".html", ".json", ".jsonc", ".rs", ".toml", ".yml", ".yaml", ".sql", ".py", ".sh", ".swift", ".kt", ".kts", ".cpp", ".h", ".ino", ".tla", ".cfg", ".txt", ".svg", ".asm", ".r", ".webmanifest", ""}
SKIP = ("node_modules/", "target/", "dist/", "programs/", "pnpm-lock.yaml", "Cargo.lock", "tests/books/", "docs/proof/")
# words a visitor reads
PUBLISHED = re.compile(r"^(README\.md|docs/(JUDGE|claims)\.md|film/.*\.(md|txt|srt)|apps/web/(index\.html|src/words/.*|public/.*\.(html|txt)))$")

# (name, pattern, where, why). Each has one line in SELF that must fail it.
LINES = [
    ("long-dash", re.compile("[\u2013\u2014\u2018\u2019\u201c\u201d]"), "docs", "use a plain hyphen, a comma and straight quotes"),
    ("claim", re.compile(r"\b(the first (app|tool|product|ever)|the only (app|tool|product|one)|impossible|nobody (else )?can|any (old )?program|any language|every country|exactly the same always|thousands of shops|works everywhere|never loses|100% safe)\b", re.I), "published", "we have no proof for that. See docs/claims.md"),
    ("leftover", re.compile(r"\b(TODO|TBD|FIXME|FILL ME|lorem ipsum|coming soon|placeholder text)\b"), "published", "finish it or take it out"),
    ("secret", re.compile(r"(AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bghp_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}|\bsk-[A-Za-z0-9_-]{24,}|xox[baprs]-[A-Za-z0-9-]{20,}|AIza[0-9A-Za-z_-]{35}|\bam(?:plify)?_secret_[A-Za-z0-9]{16,})"), "all", "take the key out and replace it at its owner"),
    ("home-path", re.compile(r"/Users/[a-z]+/|/home/(?!user/|runner/|node/)[a-z]+/|C:\\\\Users\\\\"), "all", "no paths from a personal computer"),
    ("email", re.compile(r"[A-Za-z0-9._%+-]+@(gmail|outlook|hotmail|yahoo|icloud|students?\.[a-z]+)\.[a-z.]+", re.I), "all", "no private email addresses"),
]
SELF = {
    "long-dash": "a \u2014 b",
    "claim": "This works with any program.",
    "leftover": "Cost: TBD",
    "secret": "key = AKIA" + "ABCDEFGHIJKLMNOP",
    "home-path": "see /Users/" + "someone/dev",
    "email": "write to someone" + "@gmail.com",
}


def sh(*a):
    return subprocess.run(a, cwd=ROOT, capture_output=True, text=True).stdout


def wanted(where, rel):
    if where == "all":
        return True
    if where == "published":
        return bool(PUBLISHED.match(rel))
    # the word list holds other languages, whose own quotes and dashes are correct
    return rel.endswith((".md", ".html")) and "/words/" not in rel


def check_line_rules(rel, text):
    out = []
    for name, pat, where, why in LINES:
        if not wanted(where, rel):
            continue
        for n, line in enumerate(text.split("\n"), 1):
            m = pat.search(line)
            if m and "guard-ok" not in line:
                out.append(f"{name}: {rel}:{n}: '{m.group()[:24] if name != 'secret' else '(hidden)'}' - {why}")
    return out


def check_programs(root):
    """Every old program has a licence, a source note, and files that match their hashes."""
    out = []
    base = root / "programs"
    dirs = [d for d in sorted(base.iterdir()) if d.is_dir() and not d.name.startswith("_")] if base.is_dir() else []
    for d in dirs:
        for need in ("LICENSE", "SOURCE.md", "manifest.json"):
            if not (d / need).is_file():
                out.append(f"program: programs/{d.name}/{need} is missing")
        man = d / "manifest.json"
        if not man.is_file():
            continue
        fixed = json.loads(man.read_text(encoding="utf-8")).get("fixedFiles", {})
        if not fixed:
            out.append(f"program: programs/{d.name}/manifest.json lists no fixed files")
        for name, want in fixed.items():
            f = d / "files" / name
            if not f.is_file():
                out.append(f"program: programs/{d.name}/files/{name} is missing")
            elif hashlib.sha256(f.read_bytes()).hexdigest() != want:
                out.append(f"program: programs/{d.name}/files/{name} changed. Fixed files never change")
    return out, len(dirs)


def check_screens(root):
    """The iPhone screen tests run in parts that name their tests. A test with a new name would stop every part only on GitHub."""
    at = root / "apps/ios/screens.py"
    if not at.is_file():
        return []
    done = subprocess.run([sys.executable, str(at), "--list"], capture_output=True, text=True)
    return [] if done.returncode == 0 and done.stdout.strip() else [f"apps/ios/screens.py: {(done.stderr or done.stdout).strip()[-300:] or 'names no test'}"]


def check_history():
    log = sh("git", "log", "--format=%H%x00%B%x01")
    out = []
    for item in filter(str.strip, log.split("\x01")):
        sha, body = item.strip().split("\x00", 1)
        if re.search(r"^co-authored-by:|generated with \[?claude", body, re.I | re.M):
            out.append(f"commit {sha[:9]}: has a co-author or tool line")
    return out


def files(staged):
    raw = sh("git", "diff", "--cached", "--name-only", "--diff-filter=ACMR") if staged else sh("git", "ls-files", "--cached", "--others", "--exclude-standard")
    for rel in filter(None, raw.split("\n")):
        # The old programs are not ours to change. Our own tools beside them are checked like the rest.
        if (rel.startswith(SKIP) and not rel.startswith("programs/_tools/")) or rel == "scripts/guards.py":
            continue
        p = ROOT / rel
        if p.is_file() and p.suffix.lower() in TEXT and p.stat().st_size < 2_000_000:
            yield rel, p.read_text(encoding="utf-8", errors="replace")


def selftest():
    bad = 0
    for name, _, where, _ in LINES:
        rel = {"all": "a.ts", "published": "README.md", "docs": "docs/x.md"}[where]
        red = any(x.startswith(name + ":") for x in check_line_rules(rel, SELF[name]))
        green = not check_line_rules(rel, "A plain line about a shop.")
        print(f"{name:<10} fails on a bad line: {red}   passes a good line: {green}")
        bad += not (red and green)
    with tempfile.TemporaryDirectory() as t:
        d = pathlib.Path(t) / "programs" / "x"
        (d / "files").mkdir(parents=True)
        (d / "files" / "A.EXE").write_bytes(b"one")
        (d / "LICENSE").write_text("x"); (d / "SOURCE.md").write_text("x")
        man = {"fixedFiles": {"A.EXE": hashlib.sha256(b"one").hexdigest()}}
        (d / "manifest.json").write_text(json.dumps(man))
        green = not check_programs(pathlib.Path(t))[0]
        (d / "files" / "A.EXE").write_bytes(b"two")
        red = any("changed" in x for x in check_programs(pathlib.Path(t))[0])
        (d / "LICENSE").unlink()
        red2 = any("LICENSE is missing" in x for x in check_programs(pathlib.Path(t))[0])
        print(f"program    changed file fails: {red}   missing licence fails: {red2}   good one passes: {green}")
        bad += not (red and red2 and green)
    with tempfile.TemporaryDirectory() as t:
        ios = pathlib.Path(t) / "apps/ios"
        (ios / "UITests").mkdir(parents=True)
        (ios / "screens.py").write_text((ROOT / "apps/ios/screens.py").read_text(encoding="utf-8"), encoding="utf-8")
        for file in (ROOT / "apps/ios/UITests").glob("*.swift"):
            (ios / "UITests" / file.name).write_text(file.read_text(encoding="utf-8"), encoding="utf-8")
        green = not check_screens(pathlib.Path(t))
        for file in (ios / "UITests").glob("*.swift"):
            file.write_text(file.read_text(encoding="utf-8").replace("func test_delete_", "func test_erase_"), encoding="utf-8")
        red = any("not there" in x for x in check_screens(pathlib.Path(t)))
        print(f"screens    a renamed test fails: {red}   the tests of now pass: {green}")
        bad += not (red and green)
    sys.exit(1 if bad else 0)


def main():
    if "--selftest" in sys.argv:
        selftest()
    staged = "--staged" in sys.argv
    problems, seen = [], 0
    for rel, text in files(staged):
        seen += 1
        problems += check_line_rules(rel, text)
    problems += check_screens(ROOT)
    programs = 0
    if not staged:
        if seen < 10:
            problems.append(f"guards read only {seen} files, expected 10 or more")
        more, programs = check_programs(ROOT)
        problems += more + check_history()
    print("\n".join(problems) or f"guards: clean. {seen} files, {programs} old programs")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()

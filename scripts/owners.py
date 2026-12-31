#!/usr/bin/env python3
"""Who owns a path, read from the lanes table in PLAN.md. Warns, never blocks."""
import pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


def lanes():
    text = (ROOT / "PLAN.md").read_text(encoding="utf-8")
    part = text.split("## Lanes and file ownership", 1)[1].split("\n## ", 1)[0]
    out = []
    for line in part.split("\n"):
        c = [x.strip() for x in line.strip().strip("|").split("|")]
        if len(c) == 3 and "`" in c[0]:
            for p in re.findall(r"`([^`]+)`", c[0]):
                out.append((p, c[1].replace("*", "")))
    return sorted(out, key=lambda x: -len(x[0]))


def owner(path, table):
    for p, who in table:
        if path == p or (p.endswith("/") and path.startswith(p)):
            return who
    return None


def main():
    table = lanes()
    if len(table) < 20:
        sys.exit(f"owners: read only {len(table)} paths from PLAN.md, expected 20 or more")
    args = [a for a in sys.argv[1:] if a != "--staged"]
    if "--staged" in sys.argv:
        args = subprocess.run(["git", "diff", "--cached", "--name-only"], cwd=ROOT, capture_output=True, text=True).stdout.split("\n")
    me = subprocess.run(["git", "config", "user.name"], capture_output=True, text=True).stdout.split()
    me = me[0] if me else ""
    mine = {me, "Claude", "both of us, your own rows"} if me == "Stephen" else {"Deem", "both of us, your own rows"}
    for f in filter(None, args):
        who = owner(f, table)
        if who and who not in mine:
            print(f"note: {f} belongs to {who}. Tell them, or open a pull request they review.")


if __name__ == "__main__":
    main()

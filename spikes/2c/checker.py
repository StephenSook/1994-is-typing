"""The second pair of eyes: a process of its own, with its own database login.

It is told only which try to look at. The request and the parent come from the database, the bytes from the
store, and the comparing is done by the product's own Rust code. python3 checker.py <database> <round folder> <shop>
"""
import json, os, pathlib, re, subprocess, sys, time
from pg import Pg, Refused
from sccv import BOXES
from shared import NotPlain, open_shared, read_shared

CHECK = pathlib.Path(__file__).parent / "check/target/release/check"
WHOLE_COPY = re.compile(r"[0-9a-f-]{36}-\d+-\d+\.book")  # a partial upload has another name and is never read


def compare(parent, copy, question):
    """Open both copies here, safely, and give the Rust checker the open files and not their names."""
    files = []
    try:
        files += [open_shared(parent)]
        files += [open_shared(copy)]
        run = subprocess.run([CHECK, *[f"/dev/fd/{f}" for f in files]], input=json.dumps(question), pass_fds=files,
                             capture_output=True, text=True, timeout=10, check=True)
        return json.loads(run.stdout)
    finally:
        for f in files:
            os.close(f)


def look(db, shop, store, ask):
    who = (shop, ask["job"], ask["fence"], ask["attempt"])
    job = db.call("check_job", *who)
    base = {k: job[k] for k in ("parentRev", "parentSha", "requestHash", "mapVersion")}
    answer = {"ok": False, "why": ["this is not the name of a whole copy"], "result": {}}
    if WHOLE_COPY.fullmatch(ask["object"]):
        question = {"parentSha": job["parentSha"], "sha": ask["sha"], "values": job["request"]["values"],
                    "columns": {key: column for key, column, _, _ in BOXES}}
        try:
            answer = compare(store / job["parentObject"], store / ask["object"], question)
        except NotPlain as e:
            answer = {"ok": False, "why": [str(e)], "result": {}}
    row = {**base, "sha": ask["sha"], "object": ask["object"], "ok": answer["ok"], "evidence": ask["evidence"],
           "result": {**answer["result"], "why": answer.get("why", [])}}
    return db.call("write_check", *who, row)


def main():
    database, folder = sys.argv[1], pathlib.Path(sys.argv[2])
    db, shop, end = Pg(database, "checker"), sys.argv[3], time.time() + 300
    while time.time() < end:
        for path in sorted((folder / "asks").glob("[!.]*.json")):
            try:
                look(db, shop, folder / "store", json.loads(read_shared(path)))
            except (Refused, NotPlain) as e:  # an old machine asked, or the book moved, or this is no plain file
                print(json.dumps({"refused": str(e), "ask": path.name}), flush=True)
            path.rename(path.with_suffix(".done"))
        time.sleep(0.01)


if __name__ == "__main__":
    main()

"""The second pair of eyes: a process of its own, with its own database login.

It is told only which try to look at. The request and the parent come from the database, the bytes from the
store, and the comparing is done by the product's own Rust code. python3 checker.py <database> <round folder>
"""
import json, os, pathlib, re, subprocess, sys, time
from pg import Pg, Refused
from sccv import BOXES

CHECK = pathlib.Path(__file__).parent / "check/target/release/check"
WHOLE_COPY = re.compile(r"[0-9a-f-]{36}-\d+-\d+\.book")  # a partial upload has another name and is never read


def look(db, shop, store, ask):
    who = (shop, ask["job"], ask["fence"], ask["attempt"])
    job = db.call("check_job", *who)
    base = {k: job[k] for k in ("parentRev", "parentSha", "requestHash", "mapVersion")}
    answer = {"ok": False, "why": ["this is not the name of a whole copy"], "result": {}}
    if WHOLE_COPY.fullmatch(ask["object"]):
        question = {"parentSha": job["parentSha"], "sha": ask["sha"], "values": job["request"]["values"],
                    "columns": {key: column for key, column, _, _ in BOXES}}
        run = subprocess.run([CHECK, store / job["parentObject"], store / ask["object"]], input=json.dumps(question),
                             capture_output=True, text=True, timeout=10, check=True)
        answer = json.loads(run.stdout)
    row = {**base, "sha": ask["sha"], "object": ask["object"], "ok": answer["ok"], "evidence": ask["evidence"],
           "result": {**answer["result"], "why": answer.get("why", [])}}
    return db.call("write_check", *who, row)


def main():
    database, folder = sys.argv[1], pathlib.Path(sys.argv[2])
    db, shop, end = Pg(database, "checker"), sys.argv[3], time.time() + 300
    while time.time() < end:
        for path in sorted((folder / "asks").glob("[!.]*.json")):
            try:
                look(db, shop, folder / "store", json.loads(path.read_text()))
            except Refused as e:  # an old machine asked, or the book moved
                print(json.dumps({"refused": str(e), "ask": path.name}), flush=True)
            path.rename(path.with_suffix(".done"))
        time.sleep(0.01)


if __name__ == "__main__":
    main()

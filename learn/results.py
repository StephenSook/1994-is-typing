"""The table of one round of the learner. It counts, and it judges nothing. Every word in it is from this file.

    python3 -B learn/results.py <folder with one folder for each program>

It takes only programs of our eight, and names those that did not run. `COMMIT` in the folder names the commit of the learner and `DRIVER`
the one of the driver. Every report has to come from exactly these. `by-script` in the folder of a program says how many of the questions a
script answered with an answer from an earlier run. Why a program got no map stays in its private report.
"""
import json, pathlib, sys

from learn import digest, found
from out import PLAIN

OTHERS, OURS = ("sccv", "alankar", "camera3", "dhpos", "signa", "chessclub"), ("own-club", "own-boats")
HEAD = "| Program | Map drafted | Test records | New records | Cloud typist | Copies | Control visits | Seconds | Questions | Answered by a script |"


def line(top, program, commit, driver):
    """The raw numbers of one program."""
    folder = top / program
    read = lambda name: json.loads((folder / name).read_text("utf8"))
    report, code = read("report.json"), dict(commit=commit, changed=False)
    need = lambda ok, why: ok or PLAIN.stop(f"{program}: {why}")
    need(report["program"] == program, "the report in this folder is of another program")
    need(report.get("code") == code, "the report is not from this commit")
    good = lambda part: f"{sum(found(t) for t in report['tries'] if t['part'] == part)} of 5" if report["tries"] else "not reached"
    typed = "-" if not report["published"] else "not tried"
    if (folder / "cloud.json").exists():
        said = read("cloud.json")
        need(report["published"] and digest(read("map.json")) == said["map"] == report["shas"]["map"], "the cloud typist used another map")
        need((said["learner"], said["driver"]) == (code, driver), "the cloud typist ran with other code")
        typed = ("yes, after a text was given" if said["given"] else "yes") if said["usable"] else "no"
    asked, script = int(report["given"]["allowed"]["looks"]), int((folder / "by-script").read_text())
    need(0 <= script <= asked, "a script answered more questions than were asked")
    return [program, "yes" if report["published"] else "no", good("test"), good("unseen"), typed, *(int(report[k]) for k in ("copies", "controlVisits", "seconds")), asked, script]


def table(top):
    there = {p.name for p in top.iterdir() if p.is_dir()}
    if not there or there - {*OTHERS, *OURS}:
        PLAIN.stop(f"a round has only these programs: {', '.join((*OTHERS, *OURS))}")
    commit, driver = (f"{int((top / name).read_text().strip(), 16):040x}" for name in ("COMMIT", "DRIVER"))
    got = [f"Commit `{commit}`, one run for each program."]
    for who, names in (("Programs that other people wrote", OTHERS), ("Small programs of our own", OURS)):
        rows = [line(top, p, commit, driver) for p in names if p in there]
        got += ["", f"{who}:", "", HEAD, "|---|---|---|---|---|---|---|---|---|---|", *[f"| {' | '.join(map(str, r))} |" for r in rows]]
    left = [p for p in (*OTHERS, *OURS) if p not in there]
    return got + (["", f"Not run on this commit: {', '.join(left)}."] if left else [])


if __name__ == "__main__":
    PLAIN.say(*table(pathlib.Path(sys.argv[1])))

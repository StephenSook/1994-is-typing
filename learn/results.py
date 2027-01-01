"""The table of one round of the learner. It counts, and it judges nothing. Every word in it is from this file.

    python3 -B learn/results.py <folder with one folder for each program>

It wants exactly the eight programs, with the code of one commit, and prints one line for each. `COMMIT` in the folder names that commit.
`by-script` in the folder of a program says how many of the questions a script answered with an answer from an earlier run. Why a program
was not learned stays in its private report.
"""
import json, pathlib, sys

from out import PLAIN

OTHERS, OURS = ("sccv", "alankar", "camera3", "dhpos", "signa", "chessclub"), ("own-club", "own-boats")
HEAD = "| Program | Learned | Test records | New records | Cloud typist | Copies | Control visits | Seconds | Questions | Answered by a script |"


def line(top, program):
    """The raw numbers of one program."""
    folder = top / program
    report, cloud = json.loads((folder / "report.json").read_text("utf8")), folder / "cloud.json"
    if report["program"] != program:
        PLAIN.stop("a report in this folder is of another program")
    good = lambda part: f"{sum(t['state'] != 'notSaved' and t['openedAgain'] for t in report['tries'] if t['part'] == part)} of 5" if report["tries"] else "not reached"
    typed = "-" if not report["published"] else "not tried"
    if report["published"] and cloud.exists() and (said := json.loads(cloud.read_text("utf8")))["map"] == report["shas"]["map"]:
        typed = ("yes, after a text was given" if said["given"] else "yes") if said["usable"] else "no"
    return [program, "yes" if report["published"] else "no", good("test"), good("unseen"), typed, *(int(report[k]) for k in ("copies", "controlVisits", "seconds")),
            int(report["given"]["allowed"]["looks"]), int((folder / "by-script").read_text())]


def table(top):
    there = {p.name for p in top.iterdir() if p.is_dir()}
    if there != {*OTHERS, *OURS}:
        PLAIN.stop(f"a round has exactly these eight programs: {', '.join((*OTHERS, *OURS))}")
    got = [f"Commit `{int((top / 'COMMIT').read_text().strip(), 16):040x}`, one run for each program."]
    for who, names in (("Six programs that other people wrote", OTHERS), ("Two small programs of our own", OURS)):
        rows = [line(top, p) for p in names]
        got += ["", f"{who}:", "", HEAD, "|---|---|---|---|---|---|---|---|---|---|", *[f"| {' | '.join(map(str, r))} |" for r in rows]]
    return got


if __name__ == "__main__":
    PLAIN.say(*table(pathlib.Path(sys.argv[1])))

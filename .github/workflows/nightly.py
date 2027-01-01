#!/usr/bin/env python3
"""One part of the night: random days with start numbers that nobody tried before.

  nightly.py web --part 1 --parts 6 --night 12            what the farm runs
  nightly.py web --part 1 --parts 6 --night 12 --runs 20  the same, small
  nightly.py --selftest                                   shows that a bad day is found and named

The night is the number of the workflow run, so every run has days of its own, and a second try of the same run has the same days.
A part that fails names one start number and the command that plays only that one, and plays it once more to see whether it fails again.
"""
import argparse, contextlib, os, pathlib, re, subprocess, sys, tempfile, textwrap, time

ROOT = pathlib.Path(__file__).resolve().parents[2]
# Above every number that a test in this repo uses by itself.
BASE = 1_000_000
# After a failure: how long to look for the one day that did it.
LOOK = 6 * 60
# The tests also ask that every kind of event came at least once. That is about all days together, and no single one is to blame.
# Measured over 4000 and 8000 days: the rarest kind comes on 4 of 1000 days on the iPhone, and on 8 on Android and in the web. So 70 days
# miss one of them nine times out of ten, and a full part about once in 100,000. Only a full part has to bring them all.
DULL = r"never happened: (.+)|^expected \[ (.+) \] to deeply equal \[\]"


class Kind:
    """How to play some days, how to see that the test began and that the days were really played, where a failure names its day, and why it broke without one."""

    def __init__(self, folder, runs, command, env, began, played, bad, why, report=None):
        self.folder, self.runs, self.command, self.env = folder, runs, command, env
        self.began, self.played, self.bad, self.why, self.report = began, played, bad, why, report


KINDS = {
    "android": Kind(
        "apps/android", 2500, ["./gradlew", "--console=plain", ":app:testDebugUnitTest", "--tests", "*RandomTest", "--rerun"],
        ("RUNS", "FIRST"), r"<testcase ", r"RANDOM runs {runs} steps (\d+)", r"runs, seeds \[(\d+)", r'<failure message="([^"]*)"',
        "app/build/test-results/testDebugUnitTest/TEST-typing1994.RandomTest.xml"),
    "iphone": Kind(
        ".", 3000, ["swift", "test", "--package-path", "apps/ios/Kit", "--filter", "RandomTests"],
        ("RUNS", "FIRST"), r"Test no_day_breaks_a_promise\(\) started", r"RANDOM runs {runs} steps (\d+)", r"runs, seeds \[(\d+)", r"(?:recorded an issue at \S+|Fatal error:) (.*(?:\n\u21b3 .*)?)"),
    "web": Kind(
        ".", 4000, ["pnpm", "--filter", "web", "exec", "vitest", "run", "test/whole/whole.test.ts", "--reporter=verbose"],
        ("WHOLE_RUNS", "WHOLE_SEED"), r"[\u2713\u00d7].* random stories", r'[\u2713\u00d7].*\b{runs} random stories[\s\S]*\["status \w+",(\d+)\]', r"\bseed (\d+), after", r"(?m)^ +\u2192 (.*)"),
    # One start number is one long walk here. A failure names the round, and the walk up to that round repeats it.
    "rust": Kind(
        ".", 400_000, ["rustup", "run", "stable", "cargo", "test", "--release", "--locked", "-p", "check", "--test", "random_saves", "--", "--nocapture"],
        ("RANDOM_SAVES", "RANDOM_SEED"), r"(?m)^running \d+ tests", r"\b{runs} saves, (\d+) accepted", r"WRONG .*\(round (\d+)\)", r"panicked at (.*)"),
}


def first_of(name, night, part, parts, runs):
    """No two parts and no two nights share a day. In rust each part is one walk, so its number only has to be new."""
    turn = (night - 1) * parts + part - 1
    return BASE + turn * (1 if name == "rust" else runs)


def spelled(kind, runs, first):
    inside = "" if kind.folder == "." else f"cd {kind.folder} && "
    words = " ".join(f"'{w}'" if "*" in w else w for w in kind.command)
    return f"{inside}{kind.env[0]}={runs} {kind.env[1]}={first} {words}"


def counted(kind, runs, said):
    """What really happened in these days, as the test counted it: steps, states or saves. The number of days alone is only what we asked for."""
    found = re.search(kind.played.format(runs=runs), said)
    return int(found.group(1)) if found else 0


def play(kind, runs, first, limit=None):
    """True when all days were good. The words of the test come back too. None: it did not end in time."""
    env = dict(os.environ, NO_COLOR="1", **{kind.env[0]: str(runs), kind.env[1]: str(first)})
    env.pop("FORCE_COLOR", None)
    folder = ROOT / kind.folder
    report = folder / kind.report if kind.report else None
    before = report.stat().st_mtime_ns if report and report.exists() else 0
    print(f"\n$ {spelled(kind, runs, first)}", flush=True)
    with tempfile.TemporaryDirectory() as box, tempfile.TemporaryFile("w+", encoding="utf-8", errors="replace") as out:
        # The web test writes there what happened in its stories.
        log = pathlib.Path(box, "log")
        env["WHOLE_LOG"] = str(log)
        try:
            code = subprocess.run(kind.command, cwd=folder, env=env, stdout=out, stderr=subprocess.STDOUT, timeout=limit).returncode
        except subprocess.TimeoutExpired:
            code = None
        out.seek(0)
        said = out.read() + (log.read_text(encoding="utf-8") if log.exists() else "")
    # Only a report of this run counts. One from before would say that all went well.
    if report and report.exists() and report.stat().st_mtime_ns != before:
        said += "\n" + report.read_text(encoding="utf-8", errors="replace")
    return (None if code is None else code == 0), said


def reason(kind, said):
    """Why it broke, without the numbers, which are others each time. None: the test never began, so no day can be to blame."""
    if not re.search(kind.began, said):
        return None
    found = re.findall(kind.why, said)
    # A missing kind of event can stand in front of the real one.
    real = [why for why in found if not re.search(DULL, why)] or found
    return re.sub(r"[\da-f-]*\d[\da-f-]*", "#", real[0]) if real else ""


def missing(kind, said):
    """The kinds of events that never came, when that is all that is wrong. One more reason beside them, and the list is empty."""
    found = [re.search(DULL, why) for why in re.findall(kind.why, said)]
    return [(one.group(1) or one.group(2)).strip("' ") for one in found] if all(found) else []


def one_bad_day(kind, runs, first, said, until):
    """The number that the test names. When it stopped without one, halves are tried until one day is left."""
    if named := re.search(kind.bad, said):
        return int(named.group(1))
    if kind.env[1] == "RANDOM_SEED" or missing(kind, said):
        return None
    low, count = first, runs
    while count > 1 and time.monotonic() < until:
        half = count // 2
        good, words = play(kind, half, low, max(1, until - time.monotonic()))
        if good is None:
            return None
        if named := re.search(kind.bad, words):
            return int(named.group(1))
        if good or reason(kind, words) != reason(kind, said):
            low, count = low + half, count - half
        else:
            count = half
    return low if count == 1 else None


def tell(words):
    print(words, flush=True)
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as f:
            f.write(words + "\n\n")


def night(name, kind, runs, first):
    start = time.monotonic()
    good, said = play(kind, runs, first)
    print(said[-20_000:])
    took = f"{time.monotonic() - start:.0f} s"
    what = f"{name}: {runs} from {first}"
    if good and counted(kind, runs, said):
        tell(f"{what}, all good, {took}.")
        return 0
    if good:
        tell(f"::error::{what}: the command was green, but nothing shows that the days were played.")
        return 1
    gone = ", ".join(missing(kind, said))
    if gone and runs < kind.runs and counted(kind, runs, said):
        tell(f"{what}, all good, {took}. That is too few days to bring every kind of event. Missing: {gone}.")
        return 0
    whole = spelled(kind, runs, first)
    if reason(kind, said) is None:
        tell(f"::error::{what}: the build or the start failed after {took}. No day was played, so no start number is to blame. Again: {whole}")
        return 1
    until = time.monotonic() + LOOK
    day = one_bad_day(kind, runs, first, said, until)
    if day is None:
        tell(f"::error::{what} failed after {took} and names no single number. {f'Never happened: {gone}. ' if gone else ''}The whole part: {whole}")
        return 1
    # In rust the number that starts it stays, and the walk ends at the bad round.
    again = (day + 1, first) if kind.env[1] == "RANDOM_SEED" else (1, day)
    second, words = play(kind, *again, max(60, until - time.monotonic()))
    print(words[-6_000:])
    # Red alone is not enough. It must name the same day again, or break for the same reason when it named none.
    if second is False and (str(day) in re.findall(kind.bad, words) if re.search(kind.bad, said + words) else reason(kind, words) == reason(kind, said)):
        tell(f"::error::{what} failed after {took}. Start number {again[1]} repeats it: {spelled(kind, *again)}  It failed again when played alone.")
    else:
        how = "did not end in time" if second is None else "did not fail the same way"
        tell(f"::error::{what} failed after {took}. It points to {day}, but played alone that {how}. The whole part: {whole}")
    return 1


def must(ok, why):
    """Not assert: python -O leaves that out, and the test inside it with it."""
    if not ok:
        sys.exit(f"nightly: selftest failed: {why}")


def shell(step, **env):
    """Runs the lines of one step of nightly.yml as GitHub does, and gives back how it ended and what it put out for the other jobs."""
    yml = pathlib.Path(__file__).with_suffix(".yml").read_text(encoding="utf-8")
    found = re.search(rf"(?m)^( +)- (?:id|name): {step}\n\1  run: \|\n((?:\1    .*\n)+)", yml)
    must(found, f"nightly.yml has no step {step}")
    with tempfile.TemporaryDirectory() as box:
        out = pathlib.Path(box, "out")
        out.touch()
        code = subprocess.run(["bash", "-e", "-c", env.pop("before", "") + "\n" + textwrap.dedent(found.group(2))], env=dict(os.environ, GITHUB_OUTPUT=str(out), **env), capture_output=True).returncode
        return code, out.read_text()


def selftest():
    """A stand-in for a test, with one bad day in it."""
    code = (
        "import os,sys\nruns,first=int(os.environ['RUNS']),int(os.environ['FIRST'])\nbad,how=int(sys.argv[1]),sys.argv[2]\n"
        "hit=first<=bad<first+runs\n"
        "if how=='unbuilt': sys.exit('error: cannot find X in scope')\n"
        "print('Test no_day_breaks_a_promise() started.')\n"
        "if how=='silent' and hit: sys.exit('Fatal error: it broke')\n"
        "if how=='luck' and runs>1: sys.exit(f'A promise: 1 runs, seeds [{first}]')\n"
        "if how=='another' and hit: sys.exit('Fatal error: '+('it broke' if runs>1 else 'no room'))\n"
        "if how!='empty': print(f'RANDOM runs {runs} steps {0 if how==\"still\" else runs*30}')\n"
        "if how in ('dull','both'): print('recorded an issue at R.swift:32:273: Expectation failed: seen\\n\u21b3 never happened: undone')\n"
        "if how=='both' and hit: print('recorded an issue at R.swift:30:13: Expectation failed: (steps) >= (runs * 25)')\n"
        "if how in ('dull','both'): sys.exit(1)\n"
        "if hit: sys.exit(f'A promise: 1 runs, seeds [{bad}]')\n")
    made = []

    def fake(bad, how):
        return Kind(".", 100, [sys.executable, "-c", code, str(bad), how], ("RUNS", "FIRST"), *[getattr(KINDS["iphone"], what) for what in ("began", "played", "bad", "why")])

    global tell, night
    real, tell = tell, made.append
    try:
        # Too few days may miss a rare kind of event, and a full part may not.
        for bad, how, red, words, *few in [
            (0, "dull", 0, ["all good", "Missing: undone"], 70),
            (537, "both", 1, ["Start number 537 repeats it"], 70),
            (537, "named", 1, ["Start number 537 repeats it"], 70),
            (0, "empty", 1, ["nothing shows"], 70),
            (0, "named", 0, ["all good"]),
            (537, "named", 1, ["Start number 537 repeats it: RUNS=1 FIRST=537", "failed again"]),
            (537, "silent", 1, ["Start number 537 repeats it"]),
            (0, "unbuilt", 1, ["the build or the start failed", "no start number is to blame"]),
            (0, "luck", 1, ["did not fail the same way", "The whole part: RUNS=100 FIRST=500"]),
            (537, "another", 1, ["did not fail the same way", "The whole part: RUNS=100 FIRST=500"]),
            (0, "empty", 1, ["nothing shows"]),
            (0, "still", 1, ["nothing shows"]),
            (0, "dull", 1, ["names no single number", "Never happened: undone"]),
        ]:
            must(night("fake", fake(bad, how), *(few or [100]), 500) == red and all(w in made[-1] for w in words) and ("repeats it" in made[-1]) == (bad == 537 and how != "another"), f"{how}: {made[-1:]}")
    finally:
        tell = real
    # What the real tests print when they fail.
    for name, said, day in [
        ("android", "A the phone said saved: 3 runs, seeds [77, 91]", 77), ("iphone", 'recorded an issue: "E words went: 1 runs, seeds [1000123]"', 1000123),
        ("web", "2 of 200\nseed 1000007, after save cut\nexpected", 1000007), ("rust", "WRONG 2 sccv: a row twice: key (round 4711)", 4711)]:
        must(int(re.search(KINDS[name].bad, said).group(1)) == day, name)
    # And when only a kind of event is missing. One more failure beside it, and it is not only that.
    for name, said, more in [
        ("android", '<failure message="java.lang.AssertionError: never happened: two taps on try again" type="', '\n<failure message="java.lang.AssertionError: RANDOM runs 70&#10;B saved" type="'),
        ("iphone", "recorded an issue at RandomTests.swift:32:273: Expectation failed: seen[what, default: 0] > 0\n\u21b3 never happened: two taps on try again", "\nKitTests/RandomTests.swift:19: Fatal error: it broke"),
        ("web", "   \u2192 expected [ 'two taps on try again' ] to deeply equal []\n", "   \u2192 it broke\n")]:
        must(missing(KINDS[name], said) == ["two taps on try again"] and not missing(KINDS[name], said + more) and not missing(KINDS[name], ""), f"{name}: what counts as only missing")
    # And when they are green. Each line must hold a count of what really happened, and a zero in it is no pass.
    for name, said in [
        ("android", "RANDOM runs 70 steps {} seen {{}}"), ("iphone", "RANDOM runs 70 steps {} seen "), ("rust", "70 saves, {} accepted, 9 good"),
        ("web", ' \u2713 test/whole/whole.test.ts > 70 random stories, and after 2ms\n[["two tabs",3],["status saved",{}]]')]:
        must(counted(KINDS[name], 70, said.format(41)) == 41 and not counted(KINDS[name], 70, said.format(0)) and not counted(KINDS[name], 71, said.format(41)), f"{name}: what counts as played")
    for name, kind in KINDS.items():
        parts = [(first_of(name, n, p, 4, kind.runs), kind.runs) for n in range(1, 4) for p in range(1, 5)]
        step = 1 if name == "rust" else kind.runs
        must(all(b[0] - a[0] == step for a, b in zip(parts, parts[1:])), f"{name}: parts share days or leave some out")
    # A part with more days than its place has would play those of the next part once more.
    play_it, night = night, lambda *_: 0
    try:
        for name, kind in KINDS.items():
            must(main([name, "--runs", str(kind.runs)]) == 0, f"{name}: the full size is refused")
            try:
                with open(os.devnull, "w") as quiet, contextlib.redirect_stderr(quiet):
                    must(main([name, "--runs", str(kind.runs + 1)]) is None, f"{name}: {kind.runs + 1} days reach into the next part")
            except SystemExit as no:
                must(no.code == 2, no.code)
    finally:
        night = play_it
    # The last job. Only a night that was played to its end is good, and only a said end of the judging is quiet.
    good, none = "success " * 4, "skipped " * 4
    for play_, all_, red in [
        ("yes", "success " + good, 0), ("retired", "success " + none, 0), ("", "failure " + none, 1), ("yes", "failure " + none, 1), ("", "success " + none, 1),
        ("yes", "success " + none, 1), ("yes", "success failure success success success", 1), ("yes", "success cancelled success success success", 1), ("retired", "failure " + none, 1)]:
        must(shell("verdict", PLAY=play_, ALL=all_.strip())[0] == red, f"the verdict of '{play_}' with {all_}")
    for today, play_ in [("20270213", "play=yes\n"), ("20270214", "play=retired\n"), ("", "play=yes\n")]:
        must(shell("day", before=f"date() {{ echo {today}; }}")[1] == play_, f"the plan on day '{today}'")
    yml = pathlib.Path(__file__).with_suffix(".yml").read_text(encoding="utf-8")
    must(re.search(r"\n  nightly:\n(?:    .*\n)*?    if: always\(\)\n", yml), "the last job must also run after a red plan")
    must(yml.index("id: day") < yml.index("actions/checkout"), "after the judging the plan must stop before the checkout")
    print("nightly: selftest ok, a bad day is found, named and played again")


def main(words=None):
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("name", nargs="?", choices=KINDS)
    ask.add_argument("--part", type=int, default=1)
    ask.add_argument("--parts", type=int, default=1)
    ask.add_argument("--night", type=int, default=1)
    ask.add_argument("--runs", type=int, default=0, help="0 = as many as the farm plays, and never more")
    ask.add_argument("--selftest", action="store_true")
    a = ask.parse_args(words)
    if a.selftest:
        return selftest()
    if not a.name or not 1 <= a.part <= a.parts or a.night < 1 or a.runs < 0:
        ask.error("a name, a part from 1 to --parts, a night from 1 and no negative runs")
    kind = KINDS[a.name]
    if a.runs > kind.runs:
        ask.error(f"at most {kind.runs} for {a.name}. The days after them belong to the next part")
    # The place of a part is counted with the full size, so a small try never moves the days of the real nights.
    return night(a.name, kind, a.runs or kind.runs, first_of(a.name, a.night, a.part, a.parts, kind.runs))


if __name__ == "__main__":
    sys.exit(main())

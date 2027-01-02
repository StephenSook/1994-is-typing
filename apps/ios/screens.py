#!/usr/bin/env python3
"""Runs one part of the screen tests from tests that are already built.

  python3 apps/ios/screens.py <save|delete|scan|receipt|rest> <folder Products> <folder for the report> [simulator id]
  python3 apps/ios/screens.py --list

"rest" runs every test that no other part names. A part fails when the number of passed tests is not the number that it should run.
The Pictures class is not run here: it checks nothing by itself, it takes pictures for people.
A test whose name ends with "_on_a_real_phone" is run by hand, on a phone.

With LOOK=1, when a test says nothing for some seconds, the log gets what the main thread of the app does at that moment. It is there
because a screen that hangs for one person in fifty cannot be found in any other way. It is off otherwise, because looking stops the app:
a look of 2 seconds took 23 on a quiet Mac, and tests on GitHub failed while one ran."""
import json, os, pathlib, re, subprocess, sys, threading, time

PARTS = {
    "save": ["MainPath/test_a_customer_is_typed_and_only_then_saved", "MainPath/test_an_entry_goes_out_while_the_app_is_away", "MainPath/test_without_an_address_it_says_so_and_keeps_the_entry",
             "MainPath/test_an_early_tap_does_not_take_an_entry_back", "MainPath/test_why_save_does_nothing_stays_when_the_way_on_fails",
             "Places/test_no_button_moves_by_itself", "Places/test_a_touch_that_began_before_the_buttons_changed_does_nothing"],
    "delete": ["MainPath/test_delete_reaches_everything", "MainPath/test_delete_everything_ends_the_shop_and_starts_again", "MainPath/test_an_early_tap_does_not_delete_everything", "Truths/test_an_entry_without_a_signal_waits_here_until_the_server_answers",
               "Places/test_no_button_moves_by_itself_in_long_words_and_large_letters", "Places/test_no_button_moves_by_itself_from_right_to_left"],
    "scan": ["MainPath/test_a_code_that_fits_several_boxes_asks", "MainPath/test_an_invitation_in_front_of_a_box_does_not_move_the_phone", "MainPath/test_joining_waits_for_a_yes_and_then_the_shop_stays_in_sight", "MainPath/test_keep_it_while_the_phone_waits", "MainPath/test_the_boxes_stay_where_they_are_when_the_first_picture_comes",
             "Truths/test_the_receipt_counts_the_boxes_that_match", "Truths/test_the_receipt_shows_only_the_boxes_that_the_person_is_asked_for"],
    "receipt": ["Truths/test_an_empty_battery_is_said_while_an_entry_waits", "Truths/test_a_box_that_the_old_screen_hides_says_so", "Truths/test_a_receipt_that_hides_a_box_is_never_saved_and_says_nothing_about_the_owner",
                "Truths/test_the_receipt_leads_to_the_page_about_the_checks", "Truths/test_without_a_page_the_receipt_has_no_link", "MainPath/test_keep_mine_shows_both_first", "MainPath/test_refused_words_that_are_taken_up_twice_ask_first", "MainPath/test_the_last_boxes_stay_where_they_are_when_the_line_over_save_goes"],
}
NOT_TESTS = "Pictures"
BY_HAND = "_on_a_real_phone"  # A test with this name needs a phone in the hand. No part runs it.


def every():
    """Every test in the source, as Class/name."""
    found = []
    for file in sorted(pathlib.Path(__file__).parent.glob("UITests/*.swift")):
        name = None
        for line in file.read_text(encoding="utf-8").split("\n"):
            if kind := re.match(r"(?:final )?class (\w+)", line):
                name = kind[1]
            elif test := re.match(r"\s+func (test\w*)\(", line):
                found.append(f"{name}/{test[1]}")
    return [t for t in found if not t.startswith(NOT_TESTS + "/") and not t.endswith(BY_HAND)]


def tests():
    all_, named = every(), [t for part in PARTS.values() for t in part]
    if len(set(named)) != len(named) or not set(named) <= set(all_):
        raise SystemExit(f"a part names a test twice, or one that is not there: {sorted(set(named) - set(all_))}")
    return {**PARTS, "rest": [t for t in all_ if t not in named]}


def simulator():
    """The newest iPhone 17 of this machine."""
    lists = json.loads(subprocess.run(["xcrun", "simctl", "list", "devices", "available", "-j"], check=True, capture_output=True).stdout)["devices"]
    for system in ("iOS-27-2", "iOS-27"):
        for runtime in sorted(lists, reverse=True):
            for one in lists[runtime]:
                if system in runtime and one["name"] == "iPhone 17":
                    return one["udid"]
    raise SystemExit("this machine has no iPhone 17 simulator with iOS 27")


QUIET = 6  # seconds without a word from the tests
ANIMATES = "App animations complete notification not received"


def main_thread(text):
    """The frames of the main thread in a report of `sample`, without their addresses."""
    found = re.search(r"^ +\d+ Thread_\w+[^\n]*main-thread.*?(?=^ +\d+ Thread_|^\s*$)", text, re.S | re.M)
    frames = [re.sub(r"\s*\[0x[^\]]*\]", "", line.replace("+ ", "").strip(" +!:|")) for line in (found[0].splitlines() if found else [])]
    return [f"{frame[:170]}" for frame in frames]


def look_at_app(device, file):
    """What the app does now, written to the file, and its main thread to the log."""
    asked = subprocess.run(["ps", "-axo", "pid=,command="], capture_output=True, text=True).stdout.splitlines()
    pids = [line.split()[0] for line in asked if device in line and line.endswith("/Typing1994.app/Typing1994")] or [line.split()[0] for line in asked if device in line and "/Typing1994.app/Typing1994 " in line]
    if not pids:
        return print("QUIET: the app does not run", flush=True)
    for before in [[], ["sudo", "-n"]] if os.environ.get("CI") else [[]]:
        subprocess.run([*before, "sample", pids[0], "2", "10", "-mayDie", "-file", str(file)], capture_output=True, timeout=60)
        if file.exists():
            break
    else:
        return print("QUIET: the app could not be looked at", flush=True)
    frames = main_thread(file.read_text(errors="replace"))
    print(f"QUIET for {QUIET} s, load {os.getloadavg()[0]:.0f}. The main thread of the app, {len(frames)} frames:", *frames[:12], "...", *frames[-min(60, max(0, len(frames) - 12)):], sep="\n  ", flush=True)


def run_tests(command, device, out):
    """Runs the tests, hands on what they say, and looks at the app when they go quiet. Gives the code and the number of stalls."""
    at, ended, stalls = [time.monotonic()], threading.Event(), 0

    def watch():
        looked = None
        for n in range(1, 21):
            while time.monotonic() - at[0] < QUIET or looked == at[0]:
                if ended.wait(0.5):
                    return
            looked = at[0]
            try:
                look_at_app(device, out / f"quiet-{n}.txt")
            except Exception as error:  # Looking is extra. It never decides about a test.
                print(f"QUIET: {error!r}", flush=True)

    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace") as tests:
        if os.environ.get("LOOK") == "1":
            threading.Thread(target=watch, daemon=True).start()
        for line in tests.stdout:
            at[0] = time.monotonic()
            stalls += ANIMATES in line
            print(line, end="", flush=True)
        ended.set()
    return tests.returncode, stalls


def main():
    parts = tests()
    if sys.argv[1:] == ["--list"]:
        for name, list_ in parts.items():
            print(name, len(list_), *list_)
        return
    name, products, out = sys.argv[1], pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
    run = parts[name]
    if not run:
        raise SystemExit(f"{name} has no tests")
    plans = list(products.glob("*.xctestrun"))
    if len(plans) != 1:
        raise SystemExit(f"expected one xctestrun, found {len(plans)}")
    device = sys.argv[4] if len(sys.argv) > 4 else simulator()
    out.mkdir(parents=True, exist_ok=True)
    # The first start takes minutes on a new machine. The tests begin when it is over.
    subprocess.run(["xcrun", "simctl", "bootstatus", device, "-b"], check=True, timeout=600)
    report = out / "report.xcresult"
    code, stalls = run_tests(["xcodebuild", "test-without-building", "-xctestrun", plans[0], "-destination", f"id={device}", "-parallel-testing-enabled", "NO", "-resultBundlePath", report,
                           *[f"-only-testing:UITests/{t}" for t in run]], device, out)
    print(f"{name}: the app was still moving after a minute {stalls} times")
    if code:
        raise SystemExit(code)
    told = json.loads(subprocess.run(["xcrun", "xcresulttool", "get", "test-results", "summary", "--path", report], check=True, capture_output=True).stdout)
    print(f"{name}: {told['passedTests']} of {len(run)} tests passed")
    if told["passedTests"] != len(run) or told["failedTests"] or told["skippedTests"]:
        raise SystemExit("not every test of this part ran and passed")


main()

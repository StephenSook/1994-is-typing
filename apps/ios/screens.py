#!/usr/bin/env python3
"""Runs one part of the screen tests from tests that are already built.

  python3 apps/ios/screens.py <save|delete|scan|rest> <folder Products> <folder for the report> [simulator id]
  python3 apps/ios/screens.py --list

"rest" runs every test that no other part names. A part fails when the number of passed tests is not the number that it should run.
The Pictures class is not run here: it checks nothing by itself, it takes pictures for people."""
import json, pathlib, re, subprocess, sys

PARTS = {
    "save": ["MainPath/test_a_customer_is_typed_and_only_then_saved", "MainPath/test_an_entry_goes_out_while_the_app_is_away", "MainPath/test_without_an_address_it_says_so_and_keeps_the_entry"],
    "delete": ["MainPath/test_delete_reaches_everything", "MainPath/test_delete_everything_ends_the_shop_and_starts_again", "Truths/test_an_entry_without_a_signal_waits_here_until_the_server_answers"],
    "scan": ["MainPath/test_a_code_that_fits_several_boxes_asks", "MainPath/test_an_invitation_in_front_of_a_box_does_not_move_the_phone", "MainPath/test_joining_waits_for_a_yes_and_then_the_shop_stays_in_sight", "MainPath/test_keep_it_while_the_phone_waits",
             "Truths/test_the_receipt_counts_the_boxes_that_match", "Truths/test_the_receipt_says_sent_only_of_a_box_that_was_sent"],
}
NOT_TESTS = "Pictures"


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
    return [t for t in found if not t.startswith(NOT_TESTS + "/")]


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
    code = subprocess.run(["xcodebuild", "test-without-building", "-xctestrun", plans[0], "-destination", f"id={device}", "-parallel-testing-enabled", "NO", "-resultBundlePath", report,
                           *[f"-only-testing:UITests/{t}" for t in run]]).returncode
    if code:
        raise SystemExit(code)
    told = json.loads(subprocess.run(["xcrun", "xcresulttool", "get", "test-results", "summary", "--path", report], check=True, capture_output=True).stdout)
    print(f"{name}: {told['passedTests']} of {len(run)} tests passed")
    if told["passedTests"] != len(run) or told["failedTests"] or told["skippedTests"]:
        raise SystemExit("not every test of this part ran and passed")


main()

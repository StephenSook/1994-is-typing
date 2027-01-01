"""Compares what the learner wrote with the map that was corrected by hand. It runs after the learner, on its own, and
gives nothing back to it. This is the only script here that may open the answer key.

    python3 -B learn/compare.py <folder of the learner> programs/<id>
"""
import json, pathlib, sys

from out import PLAIN

WHAT = ("column", "required", "mask", "choices", "date", "number", "maxBytes", "letters")


def plain(what, v):
    if what == "date":
        return v and [v["order"], v["yearDigits"]]
    if what == "number":
        return v and [v["places"], v["stored"]]
    return sorted(v) if what == "choices" and v else v


def compare(mine, hand):
    """Boxes are the same when they stand at the same place. Labels are not compared: a person translated them."""
    keys = lambda steps: [s["press"].get("key") or s["press"]["text"] for s in steps]
    a, b = {tuple(x["at"][:2]): x for x in mine["boxes"]}, {tuple(x["at"][:2]): x for x in hand["boxes"]}
    agree, differ = 0, []

    def one(where, what, x, y):
        nonlocal agree
        if x == y:
            agree += 1
        else:
            differ.append(dict(where=where, what=what, learner=x, hand=y))

    for at in sorted(a.keys() & b.keys()):
        one(b[at]["key"], "length", a[at]["at"][2], b[at]["at"][2])
        for what in WHAT:
            one(b[at]["key"], what, plain(what, a[at].get(what)), plain(what, b[at].get(what)))
    for what in ("file", "keyColumn"):
        one("map", what, mine[what], hand[what])
    one("map", "title", mine["expectTitle"]["text"], hand["expectTitle"]["text"])
    one("map", "way to the form", keys(mine["startKeys"] + mine["pathKeys"]), keys(hand["startKeys"] + hand["pathKeys"]))
    one("map", "keys that save", keys(mine["endKeys"] + mine["leaveKeys"]), keys(hand["endKeys"] + hand["leaveKeys"]))
    one("map", "keys that show a record", keys(mine["openRow"]["keys"]), keys(hand["openRow"]["keys"]))
    x, y = set(mine["text"]["provenLetters"]), set(hand["text"]["provenLetters"])
    one("map", "proven letters", len(x), len(y)) if x != y else one("map", "proven letters", 1, 1)
    return dict(boxes=dict(same=len(a.keys() & b.keys()), onlyLearner=[a[k]["key"] for k in sorted(a.keys() - b.keys())], onlyHand=[b[k]["key"] for k in sorted(b.keys() - a.keys())]),
                agreements=agree, differences=len(differ), list=differ)


if __name__ == "__main__":
    mine, hand = pathlib.Path(sys.argv[1]) / "map.json", pathlib.Path(sys.argv[2]) / "map.json"
    if not mine.exists():
        PLAIN.say(json.dumps(dict(boxes=None, agreements=0, differences=None, list=[], why="the learner wrote no map")))
    else:
        PLAIN.say(json.dumps(compare(json.loads(mine.read_text("utf8")), json.loads(hand.read_text("utf8"))), ensure_ascii=False, indent=1))

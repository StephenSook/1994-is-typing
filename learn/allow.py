"""What a person allowed: this key on this exact screen, where a dangerous word stands. The list is private to the shop and stays in its
folder, so nobody is asked twice. Nobody can allow all keys at once, or a key on all
screens. One yes can cover one kind of key in all boxes of one form, as long as nothing around the boxes changes.

What a person typed on the way is not in the list: the Rust side hides it on the screens, and a key that is such a text has only its
name, like ={start-2}. A yes for such a key, or for a screen where such a text can stand, holds for one run of the learner.

    python3 -B learn/allow.py <folder of the result>

shows each key that waits, with its screen, and asks. The learner goes on by itself after a yes. At a terminal it asks there.
"""
import contextlib, json, pathlib, re, sys, threading, time

from out import PLAIN

NAME = "allowed.json"
OLD = "allow.json", "allow.new"  # an earlier learner wrote whole screens into these
KINDS = "text", "Enter", "Home", "End"  # the keys that one look at a form can settle
BOX = re.compile(r"(\w+) in the box (\d+):(\d+):(\d+)")  # one of these keys, in one box alone
OURS = re.compile(r"=\{((?:start|menu|show)-\d+)\}")


class Allowed:
    def __init__(self, folder, wait=0, out=PLAIN, begins=False):
        """`begins`: the learner begins here, or begins again after an answer. What was said about a text of a person counts no more: behind
        the same name there can be another text now."""
        self.path, self.wait, self.out, self.mine = pathlib.Path(folder) / NAME, wait, out, threading.Lock()
        self.all = self.change(self.forget if begins else lambda all: None)
        self.now = set()  # what a person allowed in this run

    @staticmethod
    def forget(all):
        for screen in [s for s, one in all.items() if one["once"]]:
            del all[screen]
        for one in all.values():
            one.pop("change", None)
            one["keys"] = {k: said for k, said in one["keys"].items() if not OURS.fullmatch(k)}

    def old(self):
        """Lists of an earlier learner that can hold texts of a person. Only a person deletes them."""
        return [str(self.path.with_name(n)) for n in OLD if self.path.with_name(n).exists()]

    def change(self, do=lambda all: None):
        """Reads the list, changes it and writes it back, one at a time, also between two programs."""
        with self.out.alone(self.path.with_suffix(".lock")):
            rows = json.loads(self.path.read_text("utf8")) if self.path.exists() else []
            all = {r.pop("screen"): dict(r, keys={k["press"]: k["said"] for k in r["keys"]}) for r in rows}
            was = json.dumps(all)
            do(all)
            if json.dumps(all) != was:
                self.out.write(self.path, [dict(screen=s, **dict(one, keys=[dict(press=k, said=said) for k, said in one["keys"].items()])) for s, one in all.items()])
        return all

    def told(self, texts):
        """Every yes, for the gate. The gate looks at the real letter, and only here its name becomes that letter again."""
        real = lambda key: f"={texts[own[1]]}" if (own := OURS.fullmatch(key)) else key
        return [dict(question=screen, answer=real(key)) for screen, one in self.all.items() if one.get("over") != "form" for key, said in one["keys"].items() if said]

    def said(self):
        """Every yes of this run for exactly one screen. A text on it can become private later in the run, and then the name changes."""
        return [dict(question=screen, answer=key) for screen, key in sorted(self.now)]

    def forms(self):
        """Every yes for one kind of key on a whole form, with the boxes where it does not count."""
        return [dict(form=screen, kind=key, **{"except": one.get("except", {}).get(key, [])}) for screen, one in self.all.items() if one.get("over") == "form" for key, said in one["keys"].items() if said]

    def ended(self, screen, kind, at, did):
        """This key did more than its yes was given for. In this box it needs a yes of its own from now on, and everywhere else a new one:
        the person sees with the next question what happened. What is known about a box already ends nothing."""

        def end(all):
            one = all.get(screen)
            boxes = one and one.setdefault("except", {}).setdefault(kind, [])
            if one and list(at) not in boxes:
                boxes.append(list(at))
                one["keys"].pop(kind, None)
                one.setdefault("change", {})[kind] = [f"{kind} in the box in line {at[0]}, column {at[1]}:", *did]

        self.all = self.change(end)

    def ask(self, want, key, whole=None):
        """May this key be pressed on this screen? Waits for a person, and no answer is a no. `want`: what the gate says about the screen, with
        every private text hidden. `whole`: the lines and the cursor with nothing hidden, for the terminal and for nothing else."""
        over = want.get("kind") and ("box" if want["alone"] else "form")
        screen, one = want["screen"], dict({k: want[k] for k in ("word", "once", "cursor", "lines")}, labels=want.get("labels", []), over=over, keys={})

        def add(all):
            keys = all.setdefault(screen, one)["keys"]
            for k in KINDS if over == "form" else (key,):
                keys.setdefault(k, None)

        self.all = self.change(add)
        end = time.time() + self.wait
        while (said := self.all[screen]["keys"][key]) is None:
            if sys.stdin.isatty() and sys.stdout.isatty():
                with self.mine:
                    self.all = self.change()
                    if self.all[screen]["keys"][key] is None:
                        self.look(screen, at_terminal(self.all[screen], items(self.all[screen], key), whole, self.out))
            elif time.time() > end:
                self.wait = 0  # nobody is there, so the next key does not wait for him either
                return False
            else:
                time.sleep(0.5)
                self.all = self.change()
        if said and not over and not OURS.fullmatch(key):
            self.now.add((screen, key))
        return said

    def say(self, screen, key, yes):
        self.look(screen, {key: yes})

    def look(self, screen, said):
        """One look of a person: what he said about each key that the question named."""

        def answer(all):
            one = all[screen]
            for item, yes in said.items():
                if box := BOX.fullmatch(item):
                    kind, *at = box.groups()
                    alone = all.setdefault(":".join((screen, *at)), dict({k: v for k, v in one.items() if k not in ("keys", "except", "change", "asked")}, over="box", keys={}))
                    alone["keys"][kind] = yes
                else:
                    one["keys"][item] = yes
            one["asked"] = one.get("asked", 0) + 1

        self.all = self.change(answer)

    def waiting(self):
        """What still needs a person: key and word, each once."""
        return sorted({f"{' or '.join(items(one, key)) if one.get('over') == 'form' else key}, where {one['word']!r} stands" for one in self.change().values() for key, said in one["keys"].items() if said is None})

    def count(self):
        said = [s for one in self.change().values() for s in one["keys"].values()]
        return dict(screens=len(self.all), looks=sum(one.get("asked", 0) for one in self.all.values()), keys=len([s for s in said if s is not None]), yes=said.count(True), no=said.count(False), open=said.count(None))


def items(one, key):
    """What one look at this question settles. On a form that is each kind of key that still waits, and a key that did more than its yes was
    given for is named twice: for the other boxes, and for the box where it happened."""
    if one.get("over") != "form":
        return [key]
    wait = [k for k, said in one["keys"].items() if said is None]
    return wait + [f"{k} in the box {':'.join(map(str, at))}" for k in wait for at in one.get("except", {}).get(k, [])[-1:]]


def at_terminal(one, keys, whole=None, out=PLAIN):
    lines, cursor = whole or (one["lines"], one["cursor"])
    rows = [f"{line.rstrip()}{'   <- the cursor is here' if n == cursor[0] else ''}" for n, line in enumerate(lines)]
    out.show("", *rows, "", *about(one, keys))
    if len(keys) == 1:
        return {keys[0]: out.ask("May it? (yes or no): ").lower() in ("y", "yes")}
    return chosen(keys, out.ask(f"May it? (yes, no, or the numbers that it may not, like 2 or 2 {len(keys)}): "))


def chosen(keys, answer):
    """One answer for all of them. What nobody can read is a no for all."""
    words = answer.lower().replace(",", " ").split()
    if words in (["y"], ["yes"]):
        return dict.fromkeys(keys, True)
    if words and all(w.isascii() and w.isdigit() and 1 <= int(w) <= len(keys) for w in words):
        return {k: str(n) not in [str(int(w)) for w in words] for n, k in enumerate(keys, 1)}
    return dict.fromkeys(keys, False)


def about(one, keys):
    """What a yes means, in plain words: the danger on the screen, what happened after the last yes, and how far this one goes."""
    form = one.get("over") == "form"

    def what(key):
        if box := BOX.fullmatch(key):
            return f"press {box[1]} in the box in line {box[2]}, column {box[3]}, where it did that"
        if key == "text" and one.get("over"):
            return "type texts that it made up into the boxes, and take them out again with Backspace"
        return "type a text into the box at the cursor" if key == "text" else f"type your own text {key[2:-1]}" if OURS.fullmatch(key) else f"type the letter {key[1:]}" if key.startswith("=") else f"press {key}"

    far = {"form": "in every box of this form, as long as all around the boxes stays as it is now. The yes for a key ends when it does anything else than that",
           "box": "in the box at the cursor only, on this form"}.get(one.get("over"), "on exactly this screen")
    says = ", ".join(one.get("labels") or [one["word"]])
    did = [line for k in keys for line in one.get("change", {}).get(k, [])]
    lines = [f"This screen also says: {says}", *(["Since the last yes this happened:", *did] if did else [])]
    if len(keys) == 1:
        return [*lines, f"The learner works on a copy. It wants to {what(keys[0])}, {far}."]
    return [*lines, f"The learner works on a copy. It wants to do this, {far if form else 'on exactly this screen'}:", *[f"  {n}. {what(k)}" for n, k in enumerate(keys, 1)]]


def main():
    given = Allowed(sys.argv[1])
    for screen, one in given.all.items():
        for key in [k for k, said in one["keys"].items() if said is None]:
            if given.all[screen]["keys"][key] is None:  # one look can settle more than one key
                with contextlib.suppress(EOFError):
                    given.look(screen, at_terminal(given.all[screen], items(given.all[screen], key)))


if __name__ == "__main__":
    main()

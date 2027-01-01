"""What a person allowed: one key on exactly one screen. The list is private to the shop and stays in the folder of the result.

The learner presses only the arrows and Tab by itself, and types its own invented letters into proven boxes. For every other key it asks.
One question can name more than one key of the same screen, and each key gets its own yes or no. Nobody can allow all keys at once.
Each run begins with an empty list. `--allowed <file>` gives it the answers of an earlier run. They count for the same screens only, and the
report says how many they are.

    python3 -B learn/allow.py <folder of the result>

shows each screen that waits, and asks. At a terminal the learner asks there.
"""
import contextlib, json, pathlib, sys, threading, time

from out import PLAIN

NAME = "allowed.json"
OLD = "allow.json", "allow.new"  # an earlier learner wrote whole screens into these


class Allowed:
    def __init__(self, folder, wait=0, out=PLAIN, earlier=None, again=False):
        """`earlier`: a list of answers that a person gives at the start. What was said for one run only is not taken from it. `again`: the
        next try of this same run. It goes on with the list that it has."""
        self.path, self.wait, self.out, self.mine = pathlib.Path(folder) / NAME, wait, out, threading.Lock()
        read = self.path if again else earlier and pathlib.Path(earlier)
        rows = json.loads(read.read_text("utf8")) if read and read.exists() else []
        rows = [dict(r, keys=[k for k in r["keys"] if k["said"] is not None]) for r in rows]
        if not again:
            rows = [dict(r, asked=0, given=[k["press"] for k in r["keys"]]) for r in rows if not r["once"]]
        self.all = self.change(lambda all: (all.clear(), all.update(by_screen(r for r in rows if r["keys"]))))

    def old(self):
        """Lists of an earlier learner that can hold texts of a person. Only a person deletes them."""
        return [str(self.path.with_name(n)) for n in OLD if self.path.with_name(n).exists()]

    def change(self, do=lambda all: None):
        """Reads the list, changes it and writes it back, one at a time, also between two programs."""
        with self.out.alone(self.path.with_suffix(".lock")):
            all = by_screen(json.loads(self.path.read_text("utf8")) if self.path.exists() else [])
            was = json.dumps(all)
            do(all)
            if json.dumps(all) != was:
                self.out.write(self.path, [dict(one, screen=s, keys=[dict(press=k, said=said) for k, said in one["keys"].items()]) for s, one in all.items()])
        return all

    def yes(self):
        """Every yes, for the gate."""
        return [dict(screen=screen, key=key, clocks=one["clocks"]) for screen, one in self.all.items() for key, said in one["keys"].items() if said]

    def ask(self, want, keys, whole=None):
        """May the first of these keys be pressed on this screen? The others wait for the same screen, so one look can settle them too. No
        answer is a no. `want`: what the gate says about the screen, with every private text hidden. `whole`: the lines and the cursor with
        nothing hidden, for the terminal and for nothing else."""
        screen, key = want["screen"], keys[0]

        def add(all):
            one = all.setdefault(screen, dict({k: want[k] for k in ("once", "clocks", "cursor", "lines", "labels", "step")}, given=[], asked=0, keys={}))
            for k in keys:
                one["keys"].setdefault(k, None)

        self.all = self.change(add)
        end = time.time() + self.wait
        while (said := self.all[screen]["keys"][key]) is None:
            if sys.stdin.isatty() and sys.stdout.isatty():
                with self.mine:
                    self.all = self.change()
                    if self.all[screen]["keys"][key] is None:
                        self.look(screen, at_terminal(self.all[screen], whole, self.out))
            elif time.time() > end:
                self.wait = 0  # nobody is there, so the next key does not wait for him either
                return False
            else:
                time.sleep(0.5)
                self.all = self.change()
        return said

    def look(self, screen, said):
        """One look of a person: what he said about each key that the question named."""

        def answer(all):
            all[screen]["keys"].update(said)
            all[screen]["asked"] += 1

        self.all = self.change(answer)

    def waiting(self):
        """What still needs a person, one line for each screen."""
        return sorted({f"{', '.join(items(one))}{f', where the screen says {says}' if (says := ', '.join(one['labels'])) else ''}" for one in self.change().values() if items(one)})

    def count(self):
        """`looks`: questions that somebody answered in this run. `keysGiven`: answers that stood in the list at the start."""
        all = self.change().values()
        said = [s for one in all for k, s in one["keys"].items() if k not in one["given"]]
        early = sum(len(one["given"]) for one in all)
        return dict(screens=len(all), looks=sum(one["asked"] for one in all), keys=len([s for s in said if s is not None]), keysGiven=early, yes=said.count(True), no=said.count(False), open=sum(len(items(one)) for one in all))


def by_screen(rows):
    return {r["screen"]: dict({k: v for k, v in r.items() if k != "screen"}, keys={k["press"]: k["said"] for k in r["keys"]}) for r in rows}


def items(one):
    """The keys of this screen that still wait."""
    return [k for k, said in one["keys"].items() if said is None]


def at_terminal(one, whole=None, out=PLAIN):
    lines, cursor = whole or (one["lines"], one["cursor"])
    rows = [f"{line.rstrip()}{'   <- the cursor is here' if n == cursor[0] else ''}" for n, line in enumerate(lines)]
    keys = items(one)
    out.show("", *rows, "", *about(one, keys))
    if len(keys) == 1:
        return {keys[0]: out.ask("May it? (yes or no): ").lower() in ("y", "yes")}
    for _ in range(3):
        answer = out.ask("Which of these may it press? (the numbers, like 1 or 1 3, or none): ")
        if answer.strip().lower() in ("", "none", "no", "n") or any(chosen(keys, answer).values()):
            break
        out.say("That names no key, so it counts as a no for all of them. Each key needs its own number.")
    return chosen(keys, answer)


def chosen(keys, answer):
    """Each key gets its own yes. What nobody can read is a no for all."""
    words = answer.replace(",", " ").split()
    fine = all(w.isascii() and w.isdigit() and 1 <= int(w) <= len(keys) for w in words)
    return {k: fine and str(n) in [str(int(w)) for w in words] for n, k in enumerate(keys, 1)}


def about(one, keys):
    """What a yes means, in plain words."""
    what = lambda key: f"type the letter {key[1:]}" if key.startswith("=") else f"press {key}"
    says = [f"CAREFUL. This screen says: {', '.join(one['labels'])}"] if one["labels"] else []
    enter = ["Enter in the last box of a form can save."] if "Enter" in keys else []
    step = f", and only for this step: {one['step']}" if one.get("step") else ""  # a list of an earlier learner does not know it
    copy = f"The learner works on a copy. A yes counts for this key on exactly this screen, in this run{step}."
    if len(keys) == 1:
        return [*says, *enter, f"{copy} It wants to {what(keys[0])}."]
    return [*says, *enter, f"{copy} It wants to try:", *[f"  {n}. {what(k)}" for n, k in enumerate(keys, 1)]]


def main():
    path = pathlib.Path(sys.argv[1])
    given = Allowed.__new__(Allowed)
    given.path, given.out = path / NAME, PLAIN
    given.all = given.change()
    for screen in list(given.all):
        if items(given.all[screen]):
            with contextlib.suppress(EOFError):
                given.look(screen, at_terminal(given.all[screen]))
    PLAIN.show("", f"When the learner has stopped already, start it again with --allowed {given.path}")


if __name__ == "__main__":
    main()

"""What a person allowed: one key on exactly one screen, for one run.

The learner presses only the arrows and Tab by itself, and types its own invented letters into boxes that passed the checks of the gate. For
every other key it asks at the terminal, also for a key or a text that a person gave in advance. One question can name more than one key of the same screen, and each key gets its own yes or no. Nobody can allow all keys at once.
The answers stand in no file, so the next run asks again.
"""
import sys, threading

from out import PLAIN


class Allowed:
    def __init__(self, out=PLAIN):
        self.out, self.mine, self.all = out, threading.Lock(), {}

    def yes(self):
        """Every yes, for the gate."""
        with self.mine:
            return [dict(screen=screen, key=key, clocks=one["clocks"]) for screen, one in self.all.items() for key, said in one["keys"].items() if said]

    def ask(self, want, keys, whole):
        """May the first of these keys be pressed on this screen? The others wait for the same screen, so one look can settle them too. No
        answer is a no. `want`: what the gate says about the screen. `whole`: the lines and the cursor with nothing hidden, for the terminal."""
        with self.mine:
            one = self.all.setdefault(want["screen"], dict(want, asked=0, keys={}))
            one["keys"] = dict.fromkeys(keys) | one["keys"]
            if one["keys"][keys[0]] is None and (said := at_terminal(one, whole, self.out)):
                one["keys"].update(said)
                one["asked"] += 1
            return bool(one["keys"][keys[0]])

    def waiting(self):
        """What nobody answered, one line for each screen."""
        return sorted({f"{', '.join(items(one))}{f', where the screen says {says}' if (says := ', '.join(one['labels'])) else ''}" for one in self.all.values() if items(one)})

    def count(self):
        """`looks`: questions that somebody answered."""
        said = [s for one in self.all.values() for s in one["keys"].values()]
        return dict(looks=sum(one["asked"] for one in self.all.values()), yes=said.count(True), no=said.count(False), open=said.count(None))


def items(one):
    """The keys of this screen that nobody settled."""
    return [k for k, said in one["keys"].items() if said is None]


def at_terminal(one, whole, out):
    """Nobody at the terminal: None, and the key stays out."""
    if not (sys.stdin.isatty() and sys.stdout.isatty()):
        return None
    lines, cursor = whole
    keys = items(one)
    out.show("", *[f"{line.rstrip()}{'   <- the cursor is here' if n == cursor[0] else ''}" for n, line in enumerate(lines)], "", *about(one, keys))
    if len(keys) == 1:
        return {keys[0]: out.ask("May it? (yes or no): ").lower() in ("y", "yes")}
    return chosen(keys, out.ask("Which of these may it press? (the numbers, like 1 or 1 3, or none): "))


def chosen(keys, answer):
    """Each key gets its own yes. What nobody can read is a no for all."""
    words = answer.replace(",", " ").split()
    fine = all(w.isascii() and w.isdigit() and 1 <= int(w) <= len(keys) for w in words)
    return {k: fine and str(n) in [str(int(w)) for w in words] for n, k in enumerate(keys, 1)}


def about(one, keys):
    """What a yes means, in plain words."""
    def what(key):
        where, _, n = key[2:-1].partition("-")
        return f"type what you gave as key {n} of --{where}" if n else f"type the letter {key[1:]}" if key.startswith("=") else f"press {key}"

    says = [f"CAREFUL. This screen says: {', '.join(one['labels'])}"] if one["labels"] else []
    enter = ["Enter in the last box of a form can save."] if "Enter" in keys else []
    copy = f"The learner works on a copy. A yes counts for this key on exactly this screen, in this run, and only for this step: {one['step']}."
    if len(keys) == 1:
        return [*says, *enter, f"{copy} It wants to {what(keys[0])}."]
    return [*says, *enter, f"{copy} It wants to try:", *[f"  {n}. {what(k)}" for n, k in enumerate(keys, 1)]]

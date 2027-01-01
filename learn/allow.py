"""What a person allowed: this key on this exact screen, where a dangerous word stands. The list is private to the shop and stays in its
folder, so nobody is asked twice. Nobody can allow all keys at once, or a key on all screens.

What a person typed on the way is not in the list: the Rust side hides it on the screens, and a key that is such a text has only its
name, like ={start-2}. A yes for such a key, or for a screen where such a text can stand, holds for one run of the learner.

    python3 -B learn/allow.py <folder of the result>

shows each key that waits, with its screen, and asks. The learner goes on by itself after a yes. At a terminal it asks there.
"""
import contextlib, json, pathlib, re, sys, threading, time

from out import PLAIN

NAME = "allowed.json"
OLD = "allow.json", "allow.new"  # an earlier learner wrote whole screens into these
OURS = re.compile(r"=\{((?:start|menu|show)-\d+)\}")


class Allowed:
    def __init__(self, folder, wait=0, out=PLAIN, begins=False):
        """`begins`: the learner begins here, or begins again after an answer. What was said about a text of a person counts no more: behind
        the same name there can be another text now."""
        self.path, self.wait, self.out, self.mine = pathlib.Path(folder) / NAME, wait, out, threading.Lock()
        self.all = self.change(self.forget if begins else lambda all: None)

    @staticmethod
    def forget(all):
        for screen in [s for s, one in all.items() if one["once"]]:
            del all[screen]
        for one in all.values():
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
        return [dict(question=screen, answer=real(key)) for screen, one in self.all.items() for key, said in one["keys"].items() if said]

    def ask(self, want, key, whole=None):
        """May this key be pressed on this screen? Waits for a person, and no answer is a no. `want`: what the gate says about the screen, with
        every private text hidden. `whole`: the lines and the cursor with nothing hidden, for the terminal and for nothing else."""
        screen, one = want["screen"], dict({k: want[k] for k in ("word", "once", "cursor", "lines")}, keys={})
        self.all = self.change(lambda all: all.setdefault(screen, one)["keys"].setdefault(key, None))
        end = time.time() + self.wait
        while (said := self.all[screen]["keys"][key]) is None:
            if sys.stdin.isatty() and sys.stdout.isatty():
                with self.mine:
                    self.all = self.change()
                    if self.all[screen]["keys"][key] is None:
                        self.say(screen, key, at_terminal(self.all[screen], key, whole, self.out))
            elif time.time() > end:
                self.wait = 0  # nobody is there, so the next key does not wait for him either
                return False
            else:
                time.sleep(0.5)
                self.all = self.change()
        return said

    def say(self, screen, key, yes):
        self.all = self.change(lambda all: all[screen]["keys"].update({key: yes}))

    def waiting(self):
        """What still needs a person: key and word, each once."""
        return sorted({f"{key}, where {one['word']!r} stands" for one in self.change().values() for key, said in one["keys"].items() if said is None})

    def count(self):
        said = [s for one in self.change().values() for s in one["keys"].values()]
        return dict(screens=len(self.all), yes=said.count(True), no=said.count(False), open=said.count(None))


def at_terminal(one, key, whole=None, out=PLAIN):
    lines, cursor = whole or (one["lines"], one["cursor"])
    rows = [f"{line.rstrip()}{'   <- the cursor is here' if n == cursor[0] else ''}" for n, line in enumerate(lines)]
    out.show("", *rows, "", f"The word {one['word']!r} stands on this screen. The learner works on a copy.")
    what = "type a text into the box at the cursor" if key == "text" else f"type your own text {key[2:-1]}" if OURS.fullmatch(key) else f"type the letter {key[1:]}" if key.startswith("=") else f"press {key}"
    return out.ask(f"May it {what} here? (yes or no): ").lower() in ("y", "yes")


def main():
    given = Allowed(sys.argv[1])
    for screen, one in given.all.items():
        for key in [k for k, said in one["keys"].items() if said is None]:
            with contextlib.suppress(EOFError):
                given.say(screen, key, at_terminal(one, key))


if __name__ == "__main__":
    main()

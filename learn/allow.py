"""What a person allowed: this key on this exact screen, where a dangerous word stands. The list is private to the shop and stays in its
folder, so nobody is asked twice. Nobody can allow all keys at once, or a key on all screens.

What a person typed on the way is not in the list: the Rust side hides it on the screens, and a key that is such a text has only its
name, like ={start-2}. Nobody can tell later whether that text is still the same, so a yes for it holds for one run of the learner.

    python3 -B learn/allow.py <folder of the result>

shows each key that waits, with its screen, and asks. The learner goes on by itself after a yes. At a terminal it asks there.
"""
import contextlib, fcntl, json, os, pathlib, re, sys, threading, time

NAME = "allowed.json"
OLD = "allow.json", "allow.new"  # an earlier learner wrote whole screens into these
OURS = re.compile(r"=\{((?:start|menu|show)-\d+)\}")


class Allowed:
    def __init__(self, folder, wait=0, begins=False):
        """`begins`: a run of the learner begins here, so what was said about the texts of an earlier run counts no more."""
        self.path, self.wait, self.mine = pathlib.Path(folder) / NAME, wait, threading.Lock()
        self.all = self.change(self.forget if begins else lambda all: None)

    @staticmethod
    def forget(all):
        for one in all.values():
            one["keys"] = {k: said for k, said in one["keys"].items() if not OURS.fullmatch(k)}

    def old(self):
        """Lists of an earlier learner that can hold texts of a person. Only a person deletes them."""
        return [str(self.path.with_name(n)) for n in OLD if self.path.with_name(n).exists()]

    def change(self, do=lambda all: None):
        """Reads the list, changes it and writes it back, one at a time, also between two programs."""
        with open(self.path.with_suffix(".lock"), "w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            was = self.path.read_text("utf8") if self.path.exists() else "{}"
            all = json.loads(was)
            do(all)
            now = json.dumps(all, ensure_ascii=False, indent=1)
            if now != was:
                new = self.path.with_suffix(".new")
                with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf8") as f:
                    f.write(now)
                os.replace(new, self.path)
        return all

    def told(self, texts):
        """Every yes, for the gate. The gate looks at the real letter, and only here its name becomes that letter again."""
        real = lambda key: f"={texts[own[1]]}" if (own := OURS.fullmatch(key)) else key
        return [dict(question=screen, answer=real(key)) for screen, one in self.all.items() for key, said in one["keys"].items() if said]

    def ask(self, screen, key, word, lines, cursor, whole=None):
        """May this key be pressed on this screen? Waits for a person, and no answer is a no. `whole`: the lines and the cursor with nothing
        hidden. They are shown at the terminal and written nowhere."""
        self.all = self.change(lambda all: all.setdefault(screen, dict(word=word, cursor=cursor, lines=lines, keys={}))["keys"].setdefault(key, None))
        end = time.time() + self.wait
        while (said := self.all[screen]["keys"][key]) is None:
            if sys.stdin.isatty() and sys.stdout.isatty():
                with self.mine:
                    self.all = self.change()
                    if self.all[screen]["keys"][key] is None:
                        self.say(screen, key, at_terminal(self.all[screen], key, whole))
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


def at_terminal(one, key, whole=None):
    lines, cursor = whole or (one["lines"], one["cursor"])
    rows = [f"{line.rstrip()}{'   <- the cursor is here' if n == cursor[0] else ''}" for n, line in enumerate(lines)]
    print("\n" + "\n".join(rows) + f"\n\nThe word {one['word']!r} stands on this screen. The learner works on a copy.")
    what = "type a text into the box at the cursor" if key == "text" else f"type your own text {key[2:-1]}" if OURS.fullmatch(key) else f"type the letter {key[1:]}" if key.startswith("=") else f"press {key}"
    return input(f"May it {what} here? (yes or no): ").strip().lower() in ("y", "yes")


def main():
    given = Allowed(sys.argv[1])
    for screen, one in given.all.items():
        for key in [k for k, said in one["keys"].items() if said is None]:
            with contextlib.suppress(EOFError):
                given.say(screen, key, at_terminal(one, key))


if __name__ == "__main__":
    main()

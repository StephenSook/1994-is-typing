"""What a person allowed: this key on this exact screen, where a dangerous word stands. The list is private to the shop and stays in its
folder, so nobody is asked twice. Nobody can allow all keys at once, or a key on all screens.

    python3 -B learn/allow.py <folder of the result>

shows each key that waits, with its screen, and asks. The learner goes on by itself after a yes. At a terminal it asks there.
"""
import contextlib, fcntl, json, os, pathlib, sys, threading, time

NAME = "allow.json"


class Allowed:
    def __init__(self, folder, wait=0):
        self.path, self.wait, self.mine = pathlib.Path(folder) / NAME, wait, threading.Lock()
        self.all = self.change()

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
                new.write_text(now, "utf8")
                os.replace(new, self.path)
        return all

    def told(self):
        return [dict(question=screen, answer=" ".join(k for k, said in one["keys"].items() if said)) for screen, one in self.all.items()]

    def ask(self, screen, key, word, lines, cursor):
        """May this key be pressed on this screen? Waits for a person, and no answer is a no."""
        self.all = self.change(lambda all: all.setdefault(screen, dict(word=word, cursor=cursor, lines=lines, keys={}))["keys"].setdefault(key, None))
        end = time.time() + self.wait
        while (said := self.all[screen]["keys"][key]) is None:
            if sys.stdin.isatty() and sys.stdout.isatty():
                with self.mine:
                    self.all = self.change()
                    if self.all[screen]["keys"][key] is None:
                        self.say(screen, key, at_terminal(self.all[screen], key))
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


def at_terminal(one, key):
    rows = [f"{line.rstrip()}{'   <- the cursor is here' if n == one['cursor'][0] else ''}" for n, line in enumerate(one["lines"])]
    print("\n" + "\n".join(rows) + f"\n\nThe word {one['word']!r} stands on this screen. The learner works on a copy.")
    what = "type a text into the box at the cursor" if key == "text" else f"type the letter {key[1:]}" if key.startswith("=") else f"press {key}"
    return input(f"May it {what} here? (yes or no): ").strip().lower() in ("y", "yes")


def main():
    given = Allowed(sys.argv[1])
    for screen, one in given.all.items():
        for key in [k for k, said in one["keys"].items() if said is None]:
            with contextlib.suppress(EOFError):
                given.say(screen, key, at_terminal(one, key))


if __name__ == "__main__":
    main()

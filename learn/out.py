"""The one way out. Everything that the learner writes into a file or shows goes through here, and here the whole of it is cleaned, right
before it goes out. No other file of learn/ opens something for writing or prints, and a test looks for that.

What is private: every text that went into the old program and that the learner did not invent itself. A person typed it on the way, like a
password, or it is an old value of the shop. What counts as such a text in a line is decided in Rust.

    ONE letter     is not looked for. Which letter is missing would tell which one it is. It is never written down as a key: it has a name, ={start-2}.
    TWO letters    are hidden where they stand as a word of their own.
    THREE or more  are hidden with the whole word around them, also in capitals, cut off, or as a part of four letters.
"""
import argparse, contextlib, fcntl, json, os, pathlib, re, sys, threading, traceback

# The names of the keys in the contract.
KEYS = {"Enter", "Esc", "Tab", "Backspace", "Insert", "Delete", "Home", "End", "PageUp", "PageDown", "Up", "Down", "Left", "Right", "CtrlW", "CtrlEnter", "CtrlEnd", *(f"F{n}" for n in range(1, 11))}

# These fields stay word for word, because a program or a person looks them up again. Why no private text can stand in them:
AS_IS = {
    "program": "the name that a person gave to the program with --id",
    "form": "the name that a person gave to the form with --form",
    "start": "names of keys. `placeholders` put a name in the place of every text before the first line was written",
    "menu": "the same",
    "show": "the same, or the name of a box",
    "texts": "the names of these places, like start-2",
    "part": "one of two words of ours",
    "state": "one of two words of ours",
    "sha": "a hash of the files that were there before anything was typed",
    "shas": "hashes of the form and of the map, and `exact` looked through both of them",
    "screen": "the name of a screen in the list of keys. Where a private text can stand on it, a secret of the run is in the hash",
}
# The same for the form and the map. They go out exactly as they were tested, or not at all.
TESTED = {
    "tableSha": "a hash of a letter table that everybody has",
    "screenPrint": "a hash of the fixed words of the form. The learner made sure before that no private text stands among them",
    "provenLetters": "letters that every box takes, in the order of their table",
}
KEY = re.compile(r"=?(.|\{[a-z0-9]+(-[a-z0-9]+)*\})", re.S)  # one letter that the menu shows, or the name of a text like {start-1}
# A key of our data is the name of a field when it stands in our own code. Every other key came from a screen or from a file.
OWN = {w for p in pathlib.Path(__file__).resolve().parent.glob("*.py") if not p.name.startswith("test_") for w in re.findall(r"[a-z][A-Za-z]*", p.read_text("utf8"))}


def only_a_key(press):
    """Does a press hold nothing but the name of a key, one letter, or the name of a text? That stays as it is."""
    if isinstance(press, str):
        return press in KEYS or press == "text" or bool(KEY.fullmatch(press))
    return isinstance(press, dict) and len(press) == 1 and (press.get("key") in KEYS or bool(KEY.fullmatch(press.get("text") or "")))


class Private(Exception):
    """A private text stands in something that has to go out as it is."""


class Out:
    def __init__(self, brain=None):
        self.make, self.brain, self.held, self.lock = brain, None, [], threading.RLock()
        self.new_start()

    def new_start(self):
        """Every start has its own secret, and it goes into the name of each screen with a private text on it. So no yes of an earlier start
        counts there. The old answers stay in the list, because they were given and are counted."""
        self.salt = os.urandom(16).hex()

    # ---- what is private ----
    def hold(self, text):
        """From now on nobody may see this text."""
        with self.lock:
            if text and text not in self.held:
                self.held.append(text)

    def texts(self):
        with self.lock:
            return [t for t in self.held if len(t) > 1]

    def close(self):
        with self.lock:
            if self.brain:
                self.brain.close()
            self.brain = None

    def hide(self, lines):
        texts = self.texts()
        if not texts or not lines:
            return lines
        with self.lock:
            try:
                self.brain = self.brain or self.make()
                return self.brain("hide", lines=lines, texts=texts)["lines"]
            except Exception:
                with contextlib.suppress(Exception):
                    self.close()
                self.brain = None  # the next question gets a new one. This one has no answer, so nothing goes out
                raise

    def clean(self, thing, as_is=AS_IS):
        """The same thing without a private text in any word of it, also in the keys that are no names of ours. This is the one decision
        about what is private: what has to go out as it is, goes out only when this changes nothing."""
        found = []

        def each(x, do):
            if isinstance(x, str):
                return do(x)
            if isinstance(x, dict):
                return {k if not isinstance(k, str) or k in OWN else do(k): v if k in as_is or (k == "press" and only_a_key(v)) else each(v, do) for k, v in x.items()}
            return type(x)(each(v, do) for v in x) if isinstance(x, (list, tuple)) else x

        each(thing, found.append)
        left = iter(self.hide(found))
        return each(thing, lambda _: next(left))

    # ---- files ----
    def put(self, path, raw, new=True):
        """The only place that opens a file for writing."""
        to = path.with_name(path.name + ".new") if new else path
        with open(os.open(to, os.O_WRONLY | os.O_CREAT | (os.O_TRUNC if new else os.O_APPEND), 0o600), "wb") as f:
            f.write(raw)
        if new:
            os.replace(to, path)

    def write(self, path, thing):
        """A whole file: a text, or data as JSON."""
        thing = self.clean(thing)
        self.put(path, (thing if isinstance(thing, str) else as_file(thing)).encode())

    def add(self, path, thing):
        """One more line of a log."""
        thing = self.clean(thing)
        with self.lock:
            self.put(path, ((thing if isinstance(thing, str) else json.dumps(thing, ensure_ascii=False)) + "\n").encode(), new=False)

    def exact(self, path, raw):
        """Bytes that must not change, like a map that was tested. With a private text in them they do not go out at all."""
        thing = json.loads(raw) if path.suffix == ".json" else raw.decode("utf8", "replace")
        if self.clean(thing, TESTED) != thing:
            raise Private(f"a text that a person typed, or an old value of the shop, stands in {path.name}")
        self.put(path, raw)

    @contextlib.contextmanager
    def alone(self, path):
        """One program at a time. The file stays empty."""
        self.put(path, b"", new=False)
        with open(path, "rb") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            yield

    # ---- the terminal ----
    def say(self, *lines):
        print("\n".join(self.clean(list(map(str, lines)))), flush=True)

    def ask(self, text):
        return input(self.clean(text)).strip()

    def show(self, *lines):
        """Whole screens, with nothing hidden. Only for a person at a terminal, and never into a file or a pipe."""
        if sys.stdout.isatty():
            print("\n".join(lines), flush=True)
        else:
            self.say(*lines)

    def last(self, text, instead):
        """The last words of the program. When nobody can clean them, only `instead` is said, and that is always a sentence of ours."""
        try:
            text = self.clean(text)
        except BaseException:
            text = instead
        with contextlib.suppress(Exception):
            print(text, file=sys.stderr, flush=True)

    def stop(self, why, code=1):
        self.last(str(why), "the learner stopped, and its reason could not be cleaned, so it is not shown")
        raise SystemExit(code)

    def watch(self):
        """From now on an error that nobody expected is said here too, and not by Python itself."""
        sys.excepthook = self.broke
        threading.excepthook = lambda e: self.broke(e.exc_type, e.exc_value, e.exc_traceback)

    def broke(self, kind, error, trace):
        name = kind.__name__  # a word of our code or of Python
        try:
            text = "".join(traceback.format_exception(kind, error, trace))
        except BaseException:
            text = name
        self.last(text, f"{name}: its words could not be cleaned, so they are not shown")


def as_file(data):
    return json.dumps(data, ensure_ascii=False, indent=1) + "\n"


class Words(argparse.ArgumentParser):
    """The command line. Python repeats a word that does not fit, and that word can be a password. This says only which option it was."""

    def error(self, message):
        self.print_usage(sys.stderr)
        PLAIN.stop(re.sub(r"(unrecognized arguments|ambiguous option|value|choice): .*", r"\1", message, flags=re.S), 2)


PLAIN = Out()  # for programs that never type anything, and for the moments before a run begins

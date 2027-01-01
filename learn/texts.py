"""Texts that a person gives, without a trace on the command line. There, every program of this computer can read them.

A key called `ask` is a text that is not said on the command line. It comes from a file of the person, one line for each:

    start-1=the text

or, without a file, the person types it at the terminal. Nothing shows while they type.
"""
import getpass, os, re, stat, sys

from one import NotLearned
from out import PLAIN


def from_file(path):
    """{name: text}. The file must belong to this person alone. A wrong line is named by its number, never by its words."""
    try:
        f = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
    except OSError as e:
        raise NotLearned(f"the file with the texts does not open: {e.strerror}") from None
    try:
        s = os.fstat(f)
        if not stat.S_ISREG(s.st_mode) or s.st_uid != os.getuid():
            raise NotLearned("the file with the texts is not a normal file of yours")
        if s.st_mode & 0o077:
            raise NotLearned("other users can open the file with the texts. Do this first: chmod 600 <file>")
        raw = os.read(f, 1 << 16)
    finally:
        os.close(f)
    try:
        lines = re.split("\r?\n", raw.decode("utf-8-sig"))
    except UnicodeDecodeError:
        raise NotLearned("the file with the texts is not UTF-8") from None
    got = {}
    for n, line in enumerate(lines, 1):
        if not line:
            continue
        name = re.match(r"((?:start|menu|show)-[1-9]\d*)=(?=.)", line)
        if not name or name[1] in got:
            raise NotLearned(f"line {n} of the file with the texts is not like start-1=text, or its name was there before")
        got[name[1]] = line[name.end():]
    return got


def from_terminal(name):
    try:
        with open("/dev/tty", "rb"):
            pass
    except OSError:
        raise NotLearned(f"{name} is not given. Use --texts with a file, or start this in a terminal") from None
    return getpass.getpass(f"The text for {name} (it does not show): ")


def fill(rows, path=None, at_terminal=from_terminal):
    """{start: [...], menu: [...], show: [...]} with `=text` in the place of each `ask`."""
    given = from_file(path) if path else {}
    out = {}
    for where, steps in rows.items():
        out[where] = list(steps)
        for n, step in enumerate(steps, 1):
            if step == "ask":
                name = f"{where}-{n}"
                text = given.pop(name) if name in given else at_terminal(name) if not path else None
                if not text:
                    raise NotLearned(f"{name} has no text")
                out[where][n - 1] = f"={text}"
    if given:
        raise NotLearned(f"the file has a text for {', '.join(sorted(given))}, but no key there is called ask")
    return out


def from_command(a):
    """Puts the texts into the arguments, or stops before anything runs."""
    try:
        for where, steps in fill({w: getattr(a, w) for w in ("start", "menu", "show")}, a.texts).items():
            setattr(a, where, steps)
    except NotLearned as e:
        PLAIN.stop(e)

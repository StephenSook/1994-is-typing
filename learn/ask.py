"""Every question that the learner can ask a person, and how an answer is read. There is no other place that makes a question,
so there is no question without a use for its answer.

An answer stands on the command line of the next run, `--answer "<question>=<answer>"`. It is a gift, and the report lists it.
"""
import getpass, re, shlex, sys

from out import KEYS

NOWHERE = "nowhere"


class BadAnswer(Exception):
    """An answer that cannot be used, with the reason. It never repeats the answer: that can be a word of the shop's book."""


def secret(name):
    """A text that can be private. It never stands on a command line, where every program of this computer can read it. A person types it at the
    terminal, where nothing shows, or it is one line of the standard input."""
    text = getpass.getpass(f"The text for {name} (it does not show): ") if sys.stdin.isatty() else sys.stdin.readline().rstrip("\r\n")
    if not text:
        raise BadAnswer(f"nobody gave the text for {name}")
    return text


def one_word(text):
    if not text.strip():
        raise BadAnswer("an empty answer")
    return text.strip()


def keys(text):
    """`Down "=F" Enter`, or a line of the answers that the learner offered, like `Save = F10`."""
    line = re.fullmatch(r"[^=\"']+ = (\w+)", text.strip())
    try:
        steps = shlex.split(line[1] if line else text)
    except ValueError:
        raise BadAnswer("a quote is not closed") from None
    if not steps:
        raise BadAnswer("an empty answer")
    if any(s not in KEYS and s != "ask" and not (s[0] in "=@" and s[1:]) for s in steps):
        raise BadAnswer("a key has a name that we do not know. Names are like Enter, Down, F10, one letter begins with =, and a longer text is the word ask")
    return steps


def save_keys(text):
    """They stand in the map, and a map goes out. So a longer text, which can be a password, is none of them."""
    steps = keys(text)
    if any(s not in KEYS and not re.fullmatch("=.", s) for s in steps):
        raise BadAnswer("a key that saves is the name of a key or one letter")
    return steps


def table(text):
    n = re.fullmatch(r"(?:cp)?(\d{3,4})", text.strip().lower())
    if not n:
        raise BadAnswer("a letter table is a number like 860")
    return int(n[1])


def one_by_one(text):
    raise BadAnswer("start the learner at a terminal. There it asks, one screen at a time")


# About, question, how its answer is read, and what the answer does.
QUESTIONS = {
    "program": ("a question of the program", "{words}", one_word, "it is given to the program when it asks exactly this"),
    "way": ("a question on the way to the form", "{words}", one_word, "it is given to the program each time it asks exactly this. The map does not hold it"),
    "save": ("the save key", "Which key saves the record?", save_keys, "these keys are tried first after the last box"),
    "column": ("the box {box}", "Where does the program keep {box}?", one_word, f"this column is taken for the box, and the tests decide. The word {NOWHERE} leaves the box alone"),
    "letters": ("the letter table", "Which letters does the shop use?", table, "this table is used from the start"),
    "allow": ("keys that need a yes", "Which of these keys may the learner press?", one_by_one, "the learner shows the screen at the terminal and asks"),
    "show": ("the way to a record", "Which keys show a saved record?", keys, "the same as --show"),
}


def question(kind, answers=(), **words):
    about, text, *_ = QUESTIONS[kind]
    return dict(about=about.format(**words), question=text.format(**words), answers=list(answers))


def told(text):
    """`question=answer`. A question of the program can hold a =, and so can the keys of an answer. So our own questions come first."""
    for _, ours, *_ in QUESTIONS.values():
        head = re.escape(ours).replace(r"\{box\}", r"[^=]+").replace(r"\{words\}", "(?!)")
        if own := re.match(rf"({head})=", text):
            return dict(question=own[1], answer=text[own.end() :])
    head, mark, tail = text.rpartition("=")
    if not mark or not head or not tail:
        raise BadAnswer("write the whole question, then = and the answer")
    return dict(question=head, answer=tail)


def answer(given, kind, **words):
    """What a person said to this question, read as its kind wants it, or None."""
    _, text, read, _ = QUESTIONS[kind]
    said = next((t["answer"] for t in given if t["question"] == text.format(**words)), None)
    return None if said is None else read(said)

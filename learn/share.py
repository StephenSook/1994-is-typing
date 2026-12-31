"""Decides whether a learned form may leave the shop. It changes nothing: the files go out as they are, or not at all.

    ./scripts/learn share <folder of the learner> --to <folder> [--programs programs]

A text goes out only when it is proven: it is a value of the contract, a sentence of the learner, or fixed text of the
program. Fixed text stands in a file that the program came with and that has its hash in the manifest under `fixedFiles`.
A file of the shop's book is no proof. For everything else a person must say yes to that exact text in `confirm.json`,
which this step writes into the private folder. Nobody has to know what a name looks like.
"""
import argparse, hashlib, json, os, pathlib, re, sys, unicodedata

from learn import as_file, digest

# Words of the contract, each only in its own property.
WORDS = {
    "letters": {"as_typed", "capitals"}, "readBack": {"trimmed", "masked"}, "screen": {"main"}, "calendar": {"gregory"}, "order": {"dmy", "mdy", "ymd", "logical", "visual"},
    "proof": {"person", "words"}, "by": {"key", "last", "column"}, "decimal": {".", ","}, "oldLanguage": {"en", "pt", "it", "es", "fr", "de"},
    "stored": {"dbf-N", "dbf-F", "digits", "u8", "i16-le", "i32-le"}, "kind": {"text", "number", "date", "choice", "header", "index", "memo", "counter"},
    "note": {"the date of the last change and the number of rows", "changes with each new record: a sorted list. We did not check what is in it",
             "changes with each new record: long texts. We did not check what is in it", "changes with each new record. We did not check what is in it",
             "a date that the program fills in itself", "the program fills this in itself"},
}
SHAPES = {
    "screenPrint": r"[0-9a-f]{64}", "tableSha": r"[0-9a-f]{64}", "table": r"cp\d{3,4}", "keyboard": r"[a-z]{2}( \d{3})?", "mask": r"[9AX .,/()-]+",
    "hint": r"like \d\d/\d\d/\d\d(\d\d)?|It must be one that the program knows already", "text": r".|\{(start|menu|show)-\d+\}", "choices": r".",
    "key": r"Enter|Esc|Tab|Insert|Delete|Home|End|PageUp|PageDown|Up|Down|Left|Right|Backspace|F\d|F10|Ctrl[A-Z][a-z]*",
}
LETTER = rb"[A-Za-z\x80-\xa5]"


class Program:
    """The fixed files of a program, each with the hash that its manifest names."""

    def __init__(self, folder):
        m = json.loads((folder / "manifest.json").read_text("utf8"))
        self.id, self.files = m["id"], {}
        for name, sha in m["fixedFiles"].items():
            data = (folder / "files" / name).read_bytes()
            if hashlib.sha256(data).hexdigest() != sha:
                raise SystemExit(f"a fixed file of {self.id} is not the one in its manifest")
            self.files[name.upper()] = data
        self.all = b"\0".join(self.files.values())

    def says(self, text, table):
        """Does exactly this text stand in a fixed file, as whole words? Three letters can stand in a program by chance, so a short
        text counts only as a label: with dots, a colon or a line after it."""
        try:
            raw = text.encode(table)
        except UnicodeEncodeError:
            return False
        after = rb"(?!" + LETTER + rb")" if len(raw) >= 4 else rb" ?[.:_]{2}"
        return len(raw) >= 2 and re.search(rb"(?<!" + LETTER + rb")" + re.escape(raw) + after, self.all) is not None


def plain(text):
    """The key that the learner makes from a label."""
    text = "".join(c for c in unicodedata.normalize("NFD", text.lower()) if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def texts(data, path="", name=""):
    """Every text with its place and its property. Numbers, yes and no hold no words."""
    if isinstance(data, dict):
        return [x for k, v in data.items() for x in texts(v, f"{path}/{k}", k)]
    if isinstance(data, list):
        return [x for n, v in enumerate(data) for x in texts(v, f"{path}/{n}", name)]
    return [(path, name, data)] if isinstance(data, str) else []


def unproven(built, program, confirmed):
    """The places whose text nobody proved. A property that is not known here is never proven."""
    table = built["map"]["text"]["storage"]["table"]
    if not re.fullmatch(SHAPES["table"], table):
        return [("/map/text/storage/table", table)]
    says = lambda t: t in confirmed or program.says(t, table)
    # A box is named after its old label, so its key is as good as that label.
    keys = {f["key"] for f in built["form"]["fields"] if says(f["oldLabel"]) and re.sub(r"-\d+$", "", f["key"]) == re.sub(r"-\d+$", "", plain(f["oldLabel"]))}
    keys |= {f["key"] for f in built["form"]["fields"] if re.fullmatch(r"box-\d+", f["key"])}

    def proven(path, name, t):
        if t in WORDS.get(name, ()) or name in SHAPES and re.fullmatch(SHAPES[name], t):
            return True
        if name in ("programId", "id") and t == program.id:
            return True
        if name in ("formId", "id", "evidenceId"):
            return t in (f"{program.id}-new-record", f"learner-{program.id}-new-record") or t in confirmed
        if name == "provenLetters":
            return list(t) == sorted(set(t))  # each letter once and in order: that is no text
        if name == "key" and "/press/" not in path:
            return t in keys
        if name in ("file",):
            return t in program.files or says(t) or says(t.rsplit(".", 1)[0])
        if name == "text" and (box := re.fullmatch(r"\{([a-z0-9-]+)\}", t)):
            return box[1] in keys  # it stands for what a record holds in that box, and a box is named after its label
        return name in ("label", "oldLabel", "name", "text", "waitFor", "whenShown", "column", "keyColumn") and says(t)

    return [(path, t) for path, name, t in texts(built) if not proven(path, name, t)]


def main():
    p = argparse.ArgumentParser(description="Let a learned form go out, or say which fields hold it back.")
    p.add_argument("folder", type=pathlib.Path)
    p.add_argument("--to", type=pathlib.Path, required=True)
    p.add_argument("--programs", type=pathlib.Path, default=pathlib.Path(__file__).resolve().parents[1] / "programs")
    a = p.parse_args()
    os.umask(0o077)
    report = json.loads((a.folder / "report.json").read_text("utf8"))
    if not report["published"]:
        sys.exit("refused: this form did not pass its tests")
    raw = {n: (a.folder / f"{n}.json").read_bytes() for n in ("form", "map")}
    built = {n: json.loads(b) for n, b in raw.items()}
    # The bytes must be the ones that the learner writes: a file with a second value under one name would read the same and hold more.
    if {n: digest(b) for n, b in built.items()} != report["shas"] or any(as_file(b).encode() != raw[n] for n, b in built.items()):
        sys.exit("refused: these are not the files that were tested")
    if not re.fullmatch(r"[a-z0-9-]+", report["program"]):
        sys.exit("refused: this is no name of a program")
    ask = a.folder / "confirm.json"
    asked = json.loads(ask.read_text("utf8"))["texts"] if ask.exists() else []
    left = unproven(built, Program(a.programs / report["program"]), {x["text"] for x in asked if x["ok"] is True})
    if left:
        said = {x["text"]: x["ok"] for x in asked}
        rows = [dict(text=t, ok=said.get(t, False), at=[p for p, u in left if u == t]) for t in dict.fromkeys(t for _, t in left)]
        rows += [x for x in asked if x["ok"] is True]
        ask.write_text(json.dumps(dict(private=report["private"], how="Set ok to true for a text that is no word of the shop's book. Then share again.", texts=rows), ensure_ascii=False, indent=1) + "\n", "utf8")
        ask.chmod(0o600)
        print(f"refused: {len(left)} fields hold text that is not proven. Nothing went out. The texts stand in confirm.json in the private folder.")
        print("\n".join(path for path, _ in left))
        sys.exit(4)
    a.to.mkdir(parents=True, exist_ok=True)
    for n, b in raw.items():
        (a.to / f"{n}.json").write_bytes(b)
        (a.to / f"{n}.json").chmod(0o644)
    print(f"shared: form and map of {report['program']}, byte for byte. Confirmed by a person: {sum(x['ok'] is True for x in asked)}")


if __name__ == "__main__":
    main()

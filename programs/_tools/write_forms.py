"""Write form.json, map.json, found.json, corrections.json, manifest.json and FILES.sha256 of each program from forms.py and the files beside them.

write_forms.py <programs folder> [<id> <raw map from find_boxes.py>]... Runs anywhere with Python 3.12: no old program starts here.
"""
import hashlib, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_book import folder_sha
from dhpos_layout import LAYOUT
from facts import BOOK_FOLDERS, FACTS, PRINTS, PROVEN, TITLE_COLUMN
from forms import EVIDENCE, FORMS

# sha-256 over 256 numbers of 4 bytes: the letter of each byte, 0 for the 33 bytes that are no letter. The same rule as crates/text.
def table_sha(number):
    letters = [0 if b < 32 or b == 127 else ord(bytes([b]).decode(f"cp{number}")) for b in range(256)]
    return hashlib.sha256(b"".join(x.to_bytes(4, "little") for x in letters)).hexdigest()


def text_rule(program, f):
    letters = {"table": f"cp{f['letters']}", "tableSha": table_sha(f["letters"]), "proof": "words", "evidenceId": f.get("evidence", EVIDENCE), "order": "logical", "shaped": False}
    return {"input": letters, "screen": letters, "storage": letters, "keyboard": f["keyboard"], "provenLetters": PROVEN[program]}


def corrections(raw, boxes):
    """Every difference between what the finder found and what the map says. One line each, so anybody can count them."""
    found = {tuple(b["at"][:2]): b for b in (raw or {}).get("boxes", [])}
    out = []
    for b in boxes:
        seen = found.pop(tuple(b["at"][:2]), None)
        if seen is None:
            out.append({"box": b["key"], "what": "box added", "found": None, "now": b["at"]})
            continue
        if seen["at"] != b["at"]:
            out.append({"box": b["key"], "what": "length", "found": seen["at"], "now": b["at"]})
        if seen["column"] != b["column"]:
            out.append({"box": b["key"], "what": "column", "found": seen["column"], "now": b["column"]})
        for rule in ("mask", "date", "number", "choices"):
            if rule in b:
                out.append({"box": b["key"], "what": rule, "found": None, "now": b[rule]})
    out += [{"box": None, "what": "box taken out", "found": b["at"], "now": None} for b in found.values()]
    return out


def row_key(f, boxes):
    """The box that holds the key of a record. When the program never shows the key, it is the program that picks it."""
    box = next((b["key"] for b in boxes if b["column"] == f["keyColumn"]), None)
    return {**({"box": box} if box else {}), "picked": f.get("picked", box is None)}


def with_line(f, words, step):
    """The whole question line, for the steps where a recording or the source shows it."""
    line = f.get("lines", {}).get(words)
    return {**step, "line": dict(zip(("row", "col", "width", "text"), line))} if line else step


def write(path, value):
    with open(path, "w", encoding="utf8") as f:
        json.dump(value, f, ensure_ascii=False, indent=2)
        f.write("\n")


def main(root, raws):
    for program, f in FORMS.items():
        home = f"{root}/{program}"
        if not os.path.isdir(f"{home}/files"):
            print(program, "has no files folder yet, left out")
            continue
        if program in raws:
            write(f"{home}/found.json", json.load(open(raws[program], encoding="utf8")))
        raw = json.load(open(f"{home}/found.json", encoding="utf8")) if os.path.exists(f"{home}/found.json") else None
        boxes = [x["box"] for x in f["fields"]]
        fixes = corrections(raw, boxes)
        write(f"{home}/corrections.json", {"program": program, "rawMap": "found.json" if raw else None, "why": "found.json is what find_boxes.py wrote, never edited. map.json is the corrected map. Each line below is one correction by hand.", "corrections": fixes})
        text = text_rule(program, f)
        fields = [{**x, **({"fixed": f["fixed"][x["key"]]} if x["key"] in f.get("fixed", {}) else {})} for x in f["fields"]]
        write(f"{home}/form.json", {"id": f["id"], "programId": program, "version": 1, "name": f["name"], "oldLanguage": f["language"], "text": text, "file": f["file"], "rowKey": row_key(f, boxes), "fields": fields})
        row, title = f["title"]
        write(f"{home}/map.json", {
            "formId": f["id"], "programId": program, "version": 1, "startKeys": f["startKeys"], "pathKeys": f["pathKeys"], "boxes": boxes, "endKeys": [with_line(f, s.get("waitFor"), s) for s in f["endKeys"]], "leaveKeys": f["leaveKeys"],
            "afterSaveAnswers": [with_line(f, w, {"whenShown": w, "press": p}) for w, p in f["answers"]], "expectTitle": {"row": row, "col": TITLE_COLUMN[program], "text": title}, "screenPrint": PRINTS[program],
            "maskedCells": f["masked"], "file": f["file"], "keyColumn": f["keyColumn"], "openRow": f["openRow"], "sideChanges": f["side"], "text": text,
            "dangerKeys": [{"label": a, "press": b} for a, b in f["danger"]], "handFixes": len(fixes),
        })
        facts = FACTS[program]
        table = {"file": f["file"], "reader": "fixed" if program == "dhpos" else "dbf", "keyColumn": f["keyColumn"], **({"layout": LAYOUT} if program == "dhpos" else {})}
        files = {n: hashlib.sha256(open(f"{home}/files/{n}", "rb").read()).hexdigest() for n in sorted(os.listdir(f"{home}/files"))}
        write(f"{home}/manifest.json", {**facts, "fixedFiles": files, "bookFiles": sorted(os.listdir(f"{home}/book")), "bookFolders": BOOK_FOLDERS[program], "tables": [table], "cleanBookSha": clean_sha(home)})
        with open(f"{home}/FILES.sha256", "w") as out:  # check it with: cd programs/<id> && shasum -a 256 -c FILES.sha256
            for part in ("files", "book", "source"):
                for n in sorted(os.listdir(f"{home}/{part}")) if os.path.isdir(f"{home}/{part}") else []:
                    out.write(f"{hashlib.sha256(open(f'{home}/{part}/{n}', 'rb').read()).hexdigest()}  {part}/{n}\n")
        print(program, len(boxes), "boxes,", len(fixes), "corrections by hand,", len(files), "fixed files")


def clean_sha(home):
    """The same number as check_book.py gives for the whole starting folder: fixed files and book files together."""
    lines = []
    for part in ("files", "book"):
        for n in os.listdir(f"{home}/{part}"):
            lines.append((n, hashlib.sha256(open(f"{home}/{part}/{n}", "rb").read()).hexdigest()))
    return hashlib.sha256("".join(f"{sha}  {n}\n" for n, sha in sorted(lines)).encode()).hexdigest()


if __name__ == "__main__":
    args = sys.argv[2:]
    main(sys.argv[1], dict(zip(args[::2], args[1::2])))

"""Writes what the checker needs to read the books of Kiosk and Marjan: crates/check/tests/books/<id>/{map,manifest}.json and book/.

maps.py <kiosk or marjan> <folder from "book"> <folder from "five">   Runs anywhere with Python 3.12.
Only the data files go into the repo, with nothing but our invented records in them. Of the programs only the hashes.
Our typist cannot follow these two maps: docs/spikes/w5.md says why. The checker uses the boxes, the columns and the letters.
"""
import hashlib, json, pathlib, shutil, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "programs/_tools"), str(ROOT / "spikes/2a")]
import kiosk, marjan
from forms import WHOLE, box, key, side, text
from write_forms import table_sha, write

KIOSK_LABEL = {"name": "Name", "first": "Vorname", "street": "Adresse", "town": "Adresse, second line", "phone": "Telefon"}
KIOSK_MENU = [key("F10"), key("Right"), key("Right"), key("Right"), key("Enter"), text("k", "Kundenstamm...")]
MARJAN_LABEL = {"name": "PROGRAMMA", "disk": "DISKID", "disks": "DISKS", "archive": "ARC.", "category": "CAT"}
MARJAN_MENU = [key("Right", "Registratie"), key("Enter")]
WHAT = {
    "kiosk": {
        "script": kiosk, "typed": "Sample Beispielweg Musterstadt 0123456789",
        "map": {
            "formId": "customer", "startKeys": [key("Enter", "Kioskverwaltung"), key("Esc", "Aktuelle Bestellungen")], "pathKeys": [*KIOSK_MENU, key("Insert", "Einf\u00fcgen")],
            "boxes": [box(k, KIOSK_LABEL[k], KIOSK_LABEL[k], at, k.upper(), need=k == "name")["box"] for k, at in kiosk.BOXES.items()],
            "endKeys": [key("Enter", "Kundensatz")], "leaveKeys": [key("Esc")], "expectTitle": {"row": 3, "col": 32, "text": "Kundensatz"}, "file": "KUNDEN.DAT", "keyColumn": "NAME",
            "openRow": {"by": "key", "keys": KIOSK_MENU}, "sideChanges": [side("KUNDEN.IDX", "index", "its own list by name, written when the program ends")],
            "dangerKeys": [{"label": "Entf Entfernen", "press": {"key": "Delete"}}],
        },
        "facts": {
            "name": "Kiosk 1.2C", "maker": "Olaf Gottschalk", "year": 1993,
            "yearProof": "Its first screen says 1.2C (25.11.93). This .EXE was rebuilt by its maker in 2026 from that source. It is not the file of 1993",
            "country": "DE", "language": "de", "licence": "MIT with exceptions", "source": "https://github.com/Zordid/kiosk/tree/7815f0bfbd3cfa0921b044272d07d160142b959f", "mayShare": False, "mayHost": False, "mayFilm": False,
        },
        "layout": {"recordBytes": kiosk.SIZE, "headerBytes": kiosk.SIZE, "columns": [{"name": k.upper(), "at": at, "len": n, "type": "text-len"} for k, (at, n) in kiosk.AT.items()]},
    },
    "marjan": {
        "script": marjan, "typed": "Sample 0123456789D",
        "map": {
            "formId": "program", "startKeys": [], "pathKeys": [*MARJAN_MENU, key("Insert", "PROGRAMMA")],
            "boxes": [box(k, MARJAN_LABEL[k], MARJAN_LABEL[k], (marjan.NEW_ROW, col, n), column, need=True, **({"kind": "number", "number": WHOLE} if n == 2 else {}))["box"] for k, (col, n, column) in marjan.BOXES.items()],
            "endKeys": [key("Enter")], "leaveKeys": [key("Esc"), key("Esc"), text("J", "Zeker weten")], "expectTitle": {"row": 3, "col": 3, "text": "PROGRAMMA"}, "file": "PROGRAMS.DBF", "keyColumn": "NAME",
            "openRow": {"by": "key", "keys": [*MARJAN_MENU, key("F4")]},
            "sideChanges": [
                side("PROGRAMS.DBF", "header", "the date of the last change and the number of rows"), side("PROGRAMS.DBF", "counter", "no mark on a new line, the program writes F itself", "MERK"),
                side("DISKNRS.DBF", "counter", "a new diskette gets a line in the program's own list of diskettes. We do not read that line"),
                *[side(f"{n}.NTX", "index", "its own list") for n in ("PROGNAME", "PROGDISK", "PROGCAT", "DISKNR")],
            ],
            "dangerKeys": [{"label": "Del Wis", "press": {"key": "Delete"}}],
        },
        "facts": {
            "name": "Marjan 3.50", "maker": "Michel de Rooij", "year": 1992,
            "yearProof": "Its last words are \"(c) 1990,1991,1992 M.de Rooy, NL.\", and its source files carry the date 1/15/92",
            "country": "NL", "language": "nl", "licence": "MIT", "source": "https://github.com/michelderooij/LegacyDOS/tree/102d3598a89a950b8d8716cc696a995cf349b1a0/Marjan/350", "mayShare": False, "mayHost": False, "mayFilm": False,
        },
        "layout": None,
    },
}

name = sys.argv[1]
book, five = map(pathlib.Path, sys.argv[2:4])
it, home = WHAT[name], ROOT / "crates/check/tests/books" / name
script, fixed = it["script"], sorted(it["script"].FIXED)
shutil.rmtree(home, ignore_errors=True)
(home / "book").mkdir(parents=True)
names = sorted(p.name for p in book.iterdir() if p.name not in fixed)
for n in names:
    shutil.copyfile(book / n, home / "book" / n)
for n in range(1, len(script.FIVE) + 1):
    shutil.copyfile(five / f"{name}-{n}.json", ROOT / f"crates/check/tests/saves/{name}-{n}.json")

letters = {"table": "cp437", "tableSha": table_sha(437), "proof": "words", "evidenceId": "docs/spikes/w5.md", "order": "logical", "shaped": False}
typed = "".join(sorted({c for who in script.FIVE for value in who for c in value} | set(it["typed"])))
write(home / "map.json", {
    **it["map"], "programId": name, "version": 1, "afterSaveAnswers": [], "screenPrint": "0" * 64, "maskedCells": [], "handFixes": len(it["map"]["boxes"]),
    "text": {"input": letters, "screen": letters, "storage": letters, "keyboard": "us", "provenLetters": typed},
})


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def together(some):
    return hashlib.sha256("".join(f"{sha(book / n)}  {n}\n" for n in sorted(some)).encode()).hexdigest()


write(home / "manifest.json", {
    "id": name, "version": 1, **it["facts"], "start": {"command": fixed[-1] if name == "marjan" else fixed[0], "dosCountry": 1, "keyboard": "us", "machine": "svga_s3", "conf": {}}, "typing": "scan_code",
    "fixedFiles": {n: sha(book / n) for n in fixed}, "bookFiles": names, "bookFolders": [],
    "tables": [{"file": it["map"]["file"], "reader": "fixed" if it["layout"] else "dbf", "keyColumn": "NAME", **({"layout": it["layout"]} if it["layout"] else {})}],
    "originalSha": together(fixed), "cleanBookSha": together([*names, *fixed]),
})
print(name, len(names), "book files,", len(script.FIVE), "saves,", len(typed), "letters")

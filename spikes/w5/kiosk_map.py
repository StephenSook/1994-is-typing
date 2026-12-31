"""Writes what the checker needs to read Kiosk's customers: crates/check/tests/books/kiosk/{map,manifest}.json and book/.

kiosk_map.py <folder from "kiosk.py book"> <folder from "kiosk.py five">   Runs anywhere with Python 3.12.
Only files that hold nothing but our invented customers go into the repo. KIOSK.EXE and KIOSK.REZ stay out: hashes only.
"""
import hashlib, json, pathlib, shutil, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "programs/_tools"), str(ROOT / "spikes/2a")]
from forms import box, key, side, text
from write_forms import table_sha, write
from kiosk import AT, BOXES, FIVE, FIXED, SIZE

book, five = map(pathlib.Path, sys.argv[1:3])
home = ROOT / "crates/check/tests/books/kiosk"
shutil.rmtree(home, ignore_errors=True)
(home / "book").mkdir(parents=True)
names = sorted(p.name for p in book.iterdir() if p.name not in FIXED)
for n in names:
    shutil.copyfile(book / n, home / "book" / n)
for n in range(1, len(FIVE) + 1):
    shutil.copyfile(five / f"kiosk-{n}.json", ROOT / f"crates/check/tests/saves/kiosk-{n}.json")

LABEL = {"name": "Name", "first": "Vorname", "street": "Adresse", "town": "Adresse, second line", "phone": "Telefon"}
letters = {"table": "cp437", "tableSha": table_sha(437), "proof": "words", "evidenceId": "docs/spikes/w5.md", "order": "logical", "shaped": False}
typed = sorted({c for who in FIVE for value in who for c in value} | set("Beispielweg Musterstadt 0123456789"))
rule = {"input": letters, "screen": letters, "storage": letters, "keyboard": "us", "provenLetters": "".join(typed)}
menu = [key("F10"), key("Right"), key("Right"), key("Right"), key("Enter"), text("k", "Kundenstamm...")]
write(home / "map.json", {
    "formId": "customer", "programId": "kiosk", "version": 1, "startKeys": [key("Enter", "Kioskverwaltung"), key("Esc", "Aktuelle Bestellungen")], "pathKeys": [*menu, key("Insert", "Einf\u00fcgen")],
    "boxes": [box(k, LABEL[k], LABEL[k], at, k.upper(), need=k == "name")["box"] for k, at in BOXES.items()],
    "endKeys": [key("Enter", "Kundensatz")], "leaveKeys": [key("Esc")], "afterSaveAnswers": [], "expectTitle": {"row": 3, "col": 32, "text": "Kundensatz"},
    "screenPrint": "0" * 64, "maskedCells": [], "file": "KUNDEN.DAT", "keyColumn": "NAME", "openRow": {"by": "key", "keys": menu},
    "sideChanges": [side("KUNDEN.IDX", "index", "its own list by name, written when the program ends")], "text": rule, "dangerKeys": [{"label": "Entf Entfernen", "press": {"key": "Delete"}}], "handFixes": 5,
})
columns = [{"name": k.upper(), "at": at, "len": n, "type": "text-len"} for k, (at, n) in AT.items()]
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
write(home / "manifest.json", {
    "id": "kiosk", "version": 1, "name": "Kiosk 1.2C", "maker": "Olaf Gottschalk", "year": 1993,
    "yearProof": "Its first screen says 1.2C (25.11.93). This .EXE was rebuilt by its maker in 2026 from that source. It is not the file of 1993",
    "country": "DE", "language": "de", "licence": "MIT with exceptions", "source": "https://github.com/Zordid/kiosk/tree/7815f0b", "mayShare": False, "mayHost": False, "mayFilm": False,
    "start": {"command": "KIOSK.EXE", "dosCountry": 1, "keyboard": "us", "machine": "svga_s3", "conf": {}}, "typing": "scan_code",
    "fixedFiles": {n: sha(book / n) for n in FIXED}, "bookFiles": names,
    "tables": [{"file": "KUNDEN.DAT", "reader": "fixed", "keyColumn": "NAME", "layout": {"recordBytes": SIZE, "headerBytes": SIZE, "columns": columns}}],
    "originalSha": hashlib.sha256("".join(f"{sha(book / n)}  {n}\n" for n in FIXED).encode()).hexdigest(),
    "cleanBookSha": hashlib.sha256("".join(f"{sha(book / n)}  {n}\n" for n in sorted([*names, *FIXED])).encode()).hexdigest(),
})
print(len(names), "book files,", len(FIVE), "saves,", len(typed), "letters")

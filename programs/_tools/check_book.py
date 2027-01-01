"""Prove that a clean book holds nobody from the original. check_book.py <program> <original folder> <book folder>

no_original_name_remains: every text the original tables hold about a person (whole values, and every word of four
letters or more from the name columns), looked for in the raw bytes of every file of the book. Deleted rows,
indexes and the space between rows are raw bytes too. The same search must find names in the original, or it proves nothing.
"""
import hashlib, json, os, re, sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dbf, people

PERSON = re.compile(r"NOM|NAME|END|ADDR|DEP\d|TEL|FONE|PHONE|FAX|RG|CIC|CPF|IDEN|DRIVER|^BANCO$|^OBS$")
NAMES = re.compile(r"NOM|NAME|DEP\d|DRIVER|END|ADDR|^BANCO$|^OBS$")
TABLES = (".DBF", ".TRP")
# Words of our own invented records that also stand somewhere in an original. Each is a plain word, not a person.
# Strings of the program itself in which a word happens to stand: a column "QTDE_DIAS" (days) and the film kind "GUERRA" (war).
# "Conta do Caixa" is the first account that fluxo-caixa makes by itself.
HARMLESS = (b"QTDE_DIAS", b"GUGUERRA", b"CONTA DO CAIXA")
# The program's own files. They never change, and they may name their maker, which is his right.
FIXED = (".EXE", ".HLP", ".PIC")
COMMON = {b"RUA", b"SAMPLE", b"EXEMPLO", b"CENTRO", b"ROAD", b"NAGAR", b"BANCO", b"CONTA", b"CAIXA"}


def require_book(program, folder):
    manifest = Path(__file__).resolve().parents[1] / program / "manifest.json"
    names = json.loads(manifest.read_text())["bookFiles"]
    missing = [name for name in names if not (Path(folder) / name).is_file()]
    if not names or missing:
        sys.exit(f"FAIL {program}: missing book files: " + ", ".join(missing))


def folder_sha(folder):
    """sha-256 over one line per file, sorted by name: the file's own sha-256, two spaces, the name. Like `sha256sum`."""
    lines = [f"{hashlib.sha256(open(f'{folder}/{n}', 'rb').read()).hexdigest()}  {n}\n" for n in sorted(os.listdir(folder)) if os.path.isfile(f"{folder}/{n}")]
    return hashlib.sha256("".join(lines).encode()).hexdigest(), len(lines)


def original_people(folder):
    whole, words = set(), set()
    for name in sorted(os.listdir(folder)):
        if name == "HEADER.TXT":  # Alankar's letterhead: the shop's own name, streets and phones
            whole |= {x.strip().upper() for x in open(f"{folder}/{name}", "rb").read().splitlines() if len(x.strip()) >= 4}
        if not name.upper().endswith(TABLES) or name == "IMPRESS.DBF":  # fluxo-caixa keeps its kinds of printer there
            continue
        for _, row in dbf.rows(open(f"{folder}/{name}", "rb").read()):
            for column, value in row.items():
                text = value.strip(b" \0").upper()
                if len(set(text)) < 2:  # "XXXXXXXX" is nobody, and it also stands in the program itself
                    continue
                if PERSON.search(column) and len(re.sub(rb"[^A-Z0-9]", b"", text)) >= 4 and re.search(rb"[A-Z1-9]", text):
                    whole.add(text)
                if NAMES.search(column):
                    words |= {w for w in re.findall(rb"[A-Z\x80-\xa8]{4,}", text) if len(set(w)) > 1}
    return whole, words - COMMON


def found_in(folder, needles, fixed=False):
    hits = {}
    for name in sorted(os.listdir(folder)):
        if not os.path.isfile(f"{folder}/{name}") or name.upper().endswith(FIXED) != fixed:
            continue
        raw = open(f"{folder}/{name}", "rb").read().upper()
        for word in HARMLESS:
            raw = raw.replace(word, b"")
        for n in needles:
            if n in raw:
                hits.setdefault(name, set()).add(n)
    return hits


if __name__ == "__main__":
    program, original, book = sys.argv[1:4]
    require_book(program, book)
    whole, words = original_people(original)
    before = found_in(original, whole | words)
    after = found_in(book, whole | words)
    control = sum(map(len, before.values()))
    ok = not after and control > 0
    print(f"{'PASS' if ok else 'FAIL'} no_original_name_remains: {len(whole)} values and {len(words)} words from the original; found {control} times in the original's files, {sum(map(len, after.values()))} times in the book's {len(os.listdir(book))} files")
    for name, hits in after.items():
        print("   ", name, len(hits), "hits, lengths", sorted(map(len, hits))[:12])  # never print a person's name
    own = found_in(book, whole | words, fixed=True)
    print("in the program itself, which nobody may change:", {name: len(h) for name, h in own.items()} or "none")
    print("original", *folder_sha(original))
    print("book    ", *folder_sha(book))
    sys.exit(not ok)

"""no_original_name_remains for the DH cash register. check_dhpos.py <program folder> <sample store folder> <book folder>

Its maker's sample store has two files with sales in them (.POS and .REC). Those are not in our book: our register is a
new one. Every word of those files that is neither a thing in the stock list nor a word of the program itself could be a
person, so none may stand in the book. Words are never printed, only counted. The stock list itself is things for sale;
the words in it that are also first names are printed, for a person to read.
"""
import os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_book import folder_sha, require_book

PROGRAM, STORE, BOOK = sys.argv[1:4]
OURS = {b"SAMPLE", b"SHOP", b"KITCHEN", b"GIFTS", b"TOYS", b"PAPER"}


def words(raw):
    return {w.upper() for w in re.findall(rb"[A-Za-z]{4,}", raw)}


def read(folder, name):
    return open(f"{folder}/{name}", "rb").read()


require_book("dhpos", BOOK)
things = words(read(STORE, "KEYSHOP.TBL"))
program = set().union(*(words(read(PROGRAM, n)) for n in os.listdir(PROGRAM) if n.upper().endswith((".EXE", ".BAT", ".TXT"))))
sales = set().union(*(words(read(STORE, n)) for n in ("KEYSHOP.POS", "KEYSHOP.REC")))
unknown = sales - things - program - OURS
alone = {w: re.compile(rb"(?<![A-Z])" + w + rb"(?![A-Z])") for w in unknown}  # not a part of a longer word, as ANNE in PANNEL
data = [n for n in sorted(os.listdir(BOOK)) if os.path.isfile(f"{BOOK}/{n}") and not n.upper().endswith((".EXE", ".BAT"))]
left = {n: sum(bool(alone[w].search(read(BOOK, n).upper())) for w in unknown) for n in data}
control = sum(bool(alone[w].search(read(STORE, n).upper())) for w in unknown for n in ("KEYSHOP.POS", "KEYSHOP.REC"))
ok = not any(left.values()) and control > 0
print(f"{'PASS' if ok else 'FAIL'} no_original_name_remains [dhpos]: {len(sales)} words in the sample store's sales files, {len(unknown)} known neither as a thing nor from the program; found {control} times there, {sum(left.values())} times in the book's {len(data)} data files", {k: v for k, v in left.items() if v} or "")
print("sample store", *folder_sha(STORE))
print("program", *folder_sha(PROGRAM))
print("book", *folder_sha(BOOK))
sys.exit(not ok)

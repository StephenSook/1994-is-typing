"""The stock file KEYSHOP.TBL of the DH cash register, byte by byte. Found by typing one known value into one box at a
time and looking at which bytes changed. Bytes with no name here were never seen to change by any box we filled, or
we do not know what they mean, and the checker must refuse a change in them.

Two types are not in crates/fixed yet: "digits" (digits as text, right aligned, with `places` decimals and no mark:
"    150" is 1.50) and "u8" (one byte). A line whose STOCK is all blanks is a free place: a new thing fills it, and the
file does not grow.
"""
LAYOUT = {
    "recordBytes": 120,
    "headerBytes": 120,  # the first record holds the word VERSION
    "columns": [
        {"name": "DESC", "at": 0, "len": 24, "type": "text"},
        {"name": "PRICE", "at": 24, "len": 7, "type": "digits", "places": 2},
        {"name": "CATEGORY", "at": 31, "len": 1, "type": "u8"},  # the line in the category list, the first is 0
        {"name": "TAX", "at": 32, "len": 1, "type": "text"},
        {"name": "SOLD", "at": 33, "len": 4, "type": "i32-le", "places": 3},
        {"name": "VALUE", "at": 37, "len": 4, "type": "i32-le", "places": 2},
        {"name": "ONHAND", "at": 42, "len": 4, "type": "i32-le", "places": 3},
        {"name": "STOCK", "at": 50, "len": 14, "type": "text"},  # right aligned
        {"name": "COST", "at": 64, "len": 4, "type": "i32-le", "places": 2},
        {"name": "MODEL", "at": 68, "len": 4, "type": "i32-le", "places": 0},
        {"name": "PACK", "at": 72, "len": 2, "type": "i16-le", "places": 0},
        {"name": "VENDORNO", "at": 76, "len": 30, "type": "text"},
        {"name": "SALE", "at": 106, "len": 4, "type": "i32-le", "places": 2},
    ],
}


def read(record):
    """One record as {column: value}, numbers with their decimals."""
    out = {}
    for c in LAYOUT["columns"]:
        raw = record[c["at"] : c["at"] + c["len"]]
        if c["type"] == "text":
            out[c["name"]] = raw.decode("cp437").strip(" \0")
        elif c["type"] == "digits":
            out[c["name"]] = f"{int(raw.strip(b' \0') or b'0') / 10 ** c['places']:.{c['places']}f}"
        else:
            out[c["name"]] = f"{int.from_bytes(raw, 'little', signed=c['type'] != 'u8') / 10 ** c.get('places', 0):.{c.get('places', 0)}f}"
    return out


def records(raw):
    n = LAYOUT["recordBytes"]
    return [raw[i : i + n] for i in range(LAYOUT["headerBytes"], len(raw), n)]

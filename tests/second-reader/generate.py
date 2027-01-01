"""Seeded cases plus the shortest witnesses, reconstructed without fixture files."""

import random
import struct

from cases import PAGES, Case, ordinary, register, single, table

KINDS = ("clipper", "deleted", "blank", "cut", "extra", "header", "rows",
         "stars", "date", "logical", "float", "numeric", "memo-version",
         "dbt", "dbt-cut", "iv", "iv-cut", "fpt", "fpt-cut", "fpt-header",
         "fpt-wrong-type", "deleted-memo", "missing-memo", "wrap", "dbt-edge")


def one_cell(kind, key, rng=None):
    width = rng.randint(1, 15) if rng else 1
    bad = rng.choice("ABXYZ!") if rng else "X"
    digits = str(rng.randrange(10 ** (width - 1))).zfill(width - 1) if width > 1 else ""
    code, value = {
        "stars": ("N", "*" * width),
        "date": ("D", f"{rng.randrange(1900, 2100)}{rng.choice(['0230', '0431', '1301'])}" if rng else "19000229"),
        "logical": ("L", bad),
        "float": ("F", digits + bad),
        "numeric": ("N", bad + digits),
        "memo-version": ("M", " " * 10),
    }[kind]
    data = single(key, code, value.encode())
    if code == "L" and value == "Y":
        return Case("yes", data, key=key)
    # Both readers refuse a 0x03 table with a memo column.
    shown = None if kind == "memo-version" else value.strip()
    return Case(kind, data, key=key, valid=False, rust_value=shown)


def memo_case(kind, key, rng=None, page="cp437"):
    fox = kind.startswith("fpt")
    iv = kind.startswith("iv")
    version = 0xf5 if fox else 0x8b if iv else 0x83
    size = rng.choice([1, 64, 128, 256, 512]) if fox and rng else 512
    if iv and rng:
        size = rng.choice([512, 1024])
    block = max(1, 512 // size) + (rng.randrange(3) if rng else 0)
    text = b""
    if rng:
        length = rng.choice([1, max(1, size - 8), size, size + 1])
        text = bytes(rng.choices(range(128, 256), k=length))
    if kind == "fpt-header":
        # Use an even address inside the unused part of the header.
        block, size = (rng.randrange(4, 252) * 2 if rng else 8), 1
        text = b"X" if rng else b""
    if kind == "wrap":
        text += b"A\x8d\nB\r\nC"
    pointer = str(block).rjust(10).encode()
    flag = b"*" if kind == "deleted-memo" else b" "
    data = single(key, "M", pointer, version, flag)
    memo = bytearray(block * size)
    end = 8 + len(text)
    if fox:
        struct.pack_into(">I2xH", memo, 0, block + (end + size - 1) // size, size)
        memo.extend(struct.pack(">II", int(kind != "fpt-wrong-type"), len(text)) + text)
        if kind == "fpt-header" and rng:
            memo.extend(bytes(512 - len(memo)))
            memo[:4] = (512).to_bytes(4, "big")
    elif iv:
        struct.pack_into("<I16xH", memo, 0, block + (end + size - 1) // size, size)
        memo.extend(struct.pack("<HHI", 65535, 8, end) + text)
    else:
        if kind == "dbt-edge":
            text = text.ljust(511, b"X")[:511]
        struct.pack_into("<I12xB", memo, 0, block + (len(text) + 513) // 512, 3)
        memo.extend(text + (b"" if kind == "dbt-cut" else b"\x1a\x1a"))
    if kind in ("iv-cut", "fpt-cut"):
        memo.pop()
    ext = "FPT" if fox else "DBT"
    if kind in ("deleted-memo", "missing-memo"):
        memo, ext = b"", "-"
    valid = kind not in {"dbt-cut", "iv-cut", "fpt-cut", "fpt-header", "fpt-wrong-type", "missing-memo"}
    iv_text = text.decode(page) if kind == "iv" else None
    return Case(kind, data, bytes(memo), page, key, ext, valid, iv_text=iv_text)


def witnesses():
    yield Case("yes", single("A", "L", b"Y"))
    for kind in ("date", "stars", "float", "numeric", "logical", "memo-version"):
        yield one_cell(kind, "A")
    for kind in ("iv", "fpt-header"):
        yield memo_case(kind, "A")
    # Isolate both version checks from pointer handling and record decoding.
    fields = [("A", "M", 10, 0)]
    yield Case("memo-version", table(fields, []), valid=False)
    yield Case("iv", table(fields, [], 0x8b), struct.pack("<I16xH490x", 1, 512), extension="DBT")
    # A single heading with a NUL tax byte. The remaining slots must exist.
    data = bytearray(b" " * (2001 * 120))
    data[:9] = b"VERSION\x06\x0c"
    data[120:144] = b"---------->AB<----------"
    data[152] = 0
    data[183] = ord("1")
    yield Case("heading", bytes(data), key="STOCK")


def generated(seed, count):
    rng = random.Random(seed)
    for i in range(count):
        if i % 1500 == 0:
            yield register(rng, i // 1500)
            continue
        # Keep even two truncated files distinct by naming their first field.
        key = f"K{i:X}"
        page = rng.choice(PAGES)
        kind = KINDS[i % len(KINDS)]
        if kind in ("date", "stars", "float", "numeric", "logical", "memo-version"):
            yield one_cell(kind, key, rng)
        elif kind in ("clipper", "deleted", "blank", "cut", "extra", "header", "rows"):
            yield ordinary(rng, key, page, kind)
        else:
            yield memo_case(kind, key, rng, page)

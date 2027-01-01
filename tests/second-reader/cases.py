"""Build books in memory. A case carries the intended result independently of either read."""

import json
import struct
from pathlib import Path
from typing import NamedTuple

PROGRAMS = Path(__file__).resolve().parents[2] / "programs"
PAGES = ("cp437", "cp850", "cp860", "cp852", "cp866")


class Case(NamedTuple):
    name: str
    data: bytes
    memo: bytes = b""
    page: str = "cp437"
    key: str = "A"
    extension: str = "-"
    valid: bool = True
    # Exact value returned by Rust for an invalid one-cell file.
    rust_value: str | None = None
    iv_text: str | None = None


def samples():
    seen = set()
    for folder in sorted(PROGRAMS.glob("*/book")):
        mapping = json.loads((folder.parent / "map.json").read_text())
        page = mapping["text"]["storage"]["table"]
        if not (folder / mapping["file"]).is_file():
            raise ValueError("missing mapped table")
        for path in sorted(folder.iterdir()):
            if path.suffix.upper() not in {".DBF", ".TRP", ".TBL"}:
                continue
            data = path.read_bytes()
            key = (mapping["keyColumn"] if path.name == mapping["file"]
                   else data[32:43].split(b"\0")[0].decode("ascii"))
            sides = [p for p in folder.iterdir() if p.stem == path.stem and p.suffix in {".DBT", ".FPT"}]
            memo, ext = b"", "-"
            if sides:
                side, = sides
                seen.add(side)
                memo, ext = side.read_bytes(), side.suffix[1:]
            name = f"{folder.parent.name}/{path.name}"
            yield Case(name, data, memo, page, key, ext, name != "fluxo/IMPRESS.DBF")
    if seen != {p for p in PROGRAMS.glob("*/book/*") if p.suffix in {".DBT", ".FPT"}}:
        raise ValueError("unpaired memo")


def table(fields, rows, version=3, gap=b""):
    header = bytearray([version, 94, 1, 1]) + bytearray(28)
    width = 1
    for name, kind, size, scale in fields:
        item = bytearray(32)
        item[:len(name)] = name.encode()
        item[11] = ord(kind)
        item[16:18] = bytes([size % 256, size // 256 if kind == "C" else scale])
        width += size
        header.extend(item)
    header.extend(b"\r" + gap)
    header[4:8] = len(rows).to_bytes(4, "little")
    header[8:10] = len(header).to_bytes(2, "little")
    header[10:12] = width.to_bytes(2, "little")
    if any(len(row) != width for row in rows):
        raise ValueError("generator width")
    return bytes(header) + b"".join(rows)


def single(key, kind, value, version=3, flag=b" "):
    return table([(key, kind, len(value), 0)], [flag + value], version)


def register(rng, i):
    # The Rust register checks the whole book, including all empty places.
    data = bytearray(b" " * (2001 * 120))
    data[:9] = b"VERSION\x06\x0c"
    for slot in (1, 2000, rng.randrange(2, 2000)):
        at = 120 * slot
        data[at:at + 24] = b'Part "\x82" \\'.ljust(24)
        data[at + 24:at + 31] = str(rng.randrange(10**7)).encode().rjust(7)
        data[at + 31:at + 33] = bytes([rng.randrange(256), 48])
        data[at + 50:at + 64] = str(i * 2000 + slot).encode().rjust(14)
        for offset in (33, 37, 42, 64, 68, 106):
            struct.pack_into("<i", data, at + offset, rng.randint(-2**31, 2**31 - 1))
        struct.pack_into("<h", data, at + 72, rng.randint(-32768, 32767))
    if i == 1:
        data.pop()
    if i == 2:
        data.append(0)
    if i == 3:
        data[144] = 42
    if i == 4:
        data[170] = 65
    return Case("register", bytes(data), key="STOCK", valid=i not in (1, 2, 3, 4))


def ordinary(rng, key, page, scenario):
    length = rng.randint(256, 600) if scenario == "clipper" else rng.randint(2, 48)
    amount = "F" if scenario == "rows" else "N"
    fields = [(key, "C", length, 0), ("AMT", amount, 9, 2), ("DAY", "D", 8, 0), ("OK", "L", 1, 0)]
    rows = []
    for i in range(rng.randint(2, 6)):
        flag = b"*" if scenario == "deleted" and i % 2 == 0 else b" "
        text = bytes(rng.choice((34, 92, 32, rng.randrange(128, 256))) for _ in range(length))
        price = b" " * 9 if scenario == "blank" else f"{rng.randint(-9999, 9999):6}.25".encode()
        day = rng.choice((b" " * 8, b"20000229", b"19941231"))
        rows.append(flag + text + price + day + rng.choice([b"T", b"F", b" "]))
    data = table(fields, rows, gap=rng.choice([b"", b"\0"]))
    if scenario == "cut":
        data = data[:rng.randrange(43, len(data))]
    elif scenario == "extra":
        data += b"\x1a" + rng.randbytes(rng.randint(1, 20))
    elif scenario == "header":
        data = data[:8] + rng.choice([b"\x1f\0", b"\xa0\0", b"\xff\xff"]) + data[10:]
    elif rng.randrange(2):
        data += b"\x1a"
    good = scenario not in ("cut", "extra", "header")
    return Case(scenario, data, page=page, valid=good, key=key)

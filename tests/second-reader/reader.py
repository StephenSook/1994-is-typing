"""DOS book reader. See README.md for the byte layouts and strict checks."""

import re
import struct
from datetime import date


def require(ok, why):
    if not ok:
        raise ValueError(why)


def note(raw, version, memo):
    if len(raw) == 4:
        block = int.from_bytes(raw, "little")
    else:
        digits = raw.lstrip(b" ") or b"0"
        require(digits.isdigit(), "memo number")
        block = int(digits)
    if not block:
        return b""
    require(len(memo) >= 512, "memo header")
    if version == 0x83:
        start = block * 512
        end = memo.find(b"\x1a", start)
        require(end >= start, "missing DBT end")
        return memo[start:end]
    if version in (0x8B, 0xCB):
        start = block * int.from_bytes(memo[20:22], "little")
        require(memo[start:start + 4] == b"\xff\xff\x08\0", "DBT signature")
        # The DBT length counts the eight bytes in front of the text.
        end = start + int.from_bytes(memo[start + 4:start + 8], "little")
    else:
        start = block * int.from_bytes(memo[6:8], "big")
        require(memo[start:start + 4] == b"\0\0\0\1", "FPT text signature")
        end = start + 8 + int.from_bytes(memo[start + 4:start + 8], "big")
    require(512 <= start and start + 8 <= end <= len(memo), "memo bounds")
    return memo[start + 8:end]


def field(kind, raw, page, version, memo):
    if kind == "C":
        return raw.decode(page).rstrip(" ")
    if kind == "M":
        text = note(raw, version, memo)
        return text.replace(b"\x8d\n", b" ").replace(b"\r\n", b"\n").decode(page)
    if kind == "I":
        return str(int.from_bytes(raw, "little", signed=True))
    if kind == "L":
        flag = raw.upper()
        require(flag in b"TFYN? ", "logical")
        return {b"Y": "T", b"N": "F", b"?": "", b" ": ""}.get(flag, flag.decode())
    if not raw.strip(b" "):
        return ""
    if kind == "D":
        require(raw.isdigit(), "date")
        date(int(raw[:4]), int(raw[4:6]), int(raw[6:]))
        return raw.decode()
    number = raw.lstrip(b" ")
    require(re.fullmatch(rb"-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)", number), "number")
    return number.decode()


def dbf(data, memo=b"", page="cp437"):
    require(len(data) >= 33, "short header")
    version, count, start, size = struct.unpack_from("<B3xIHH", data)
    require(version in (3, 0x83, 0x8B, 0xCB, 0x43, 0x63, 0xF5, 0xFB, 0x30), "version")
    require(not data[15], "encrypted")
    end = start + count * size
    require(end <= len(data) and data[end:] in (b"", b"\x1a"), "file length")
    fields = {}
    pos = 32
    while pos < start and data[pos] != 13:
        require(pos + 32 < start, "short descriptor")
        name, code, width, scale = struct.unpack_from("<11sc4xBB", data, pos)
        name = name.split(b"\0", 1)[0].decode("ascii").upper()
        kind = code.decode("ascii")
        require(name and name not in fields, "field name")
        require(kind in "CNFLDMI", "field type")
        if kind == "C":
            width += scale << 8
        sizes = {"L": 1, "D": 8, "I": 4, "M": 4 if version == 0x30 else 10}
        require(width and sizes.get(kind, width) == width, "field width")
        require(kind != "M" or version in (0x83, 0x8B, 0xCB, 0xF5, 0xFB, 0x30), "memo type")
        fields[name] = kind, width
        pos += 32
    require(fields and pos < start, "missing descriptor end")
    record = struct.Struct("<c" + "".join(f"{width}s" for _, width in fields.values()))
    require(record.size == size, "row length")
    rows = []
    for flag, *cells in record.iter_unpack(memoryview(data)[start:end]):
        require(flag in (b" ", b"*"), "delete flag")
        # Keep the slot. Deleted data may point to a reused memo block.
        rows.append(None if flag == b"*" else {
            name: field(fields[name][0], raw, page, version, memo)
            for name, raw in zip(fields, cells, strict=True)
        })
    return rows


def scaled(value, places):
    whole, fraction = divmod(abs(value), 10 ** places)
    return ("-" if value < 0 else "") + f"{whole}.{fraction:0{places}d}"


def stock(data, page="cp437"):
    record = struct.Struct("<24s7sBc ii x i 4x14s iih 2x30s i 10x")
    require(len(data) >= record.size and not len(data) % record.size, "stock length")
    rows = []
    for cells in record.iter_unpack(memoryview(data)[record.size:]):
        desc, price, category, tax, sold, value, qty, code, cost, model, pack, vendor, sale = cells
        if code == b" " * 14:
            rows.append(None)
            continue
        require(code.lstrip(b" ").isdigit(), "stock number")
        digits = price.lstrip(b" ")
        require(not digits or digits.isdigit(), "price")
        rows.append(dict(
            STOCK=code.decode(page).strip(" "), DESC=desc.decode(page).rstrip(" "),
            PRICE=scaled(int(digits), 2) if digits else "", CATEGORY=str(category),
            TAX=tax.decode(page).strip(" "), SOLD=scaled(sold, 3), VALUE=scaled(value, 2),
            ONHAND=scaled(qty, 3), COST=scaled(cost, 2), MODEL=str(model), PACK=str(pack),
            VENDORNO=vendor.decode(page).rstrip(" "), SALE=scaled(sale, 2),
        ))
    return rows

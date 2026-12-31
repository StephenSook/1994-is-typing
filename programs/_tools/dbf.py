"""Read a dBase table, or make an empty copy of it. Only what our four programs need."""
import struct


def columns(raw):
    out, at = [], 32
    while raw[at] != 13:
        out.append((raw[at : at + 11].split(b"\0")[0].decode("ascii"), chr(raw[at + 11]), raw[at + 16]))
        at += 32
    return out


def rows(raw):
    """[(deleted?, {column: bytes})], deleted rows too."""
    count, head, size = struct.unpack("<IHH", raw[4:12])
    out = []
    for i in range(count):
        row, at, one = raw[head + i * size : head + (i + 1) * size], 1, {}
        for name, _, n in columns(raw):
            one[name] = row[at : at + n]
            at += n
        out.append((row[:1] == b"*", one))
    return out


def emptied(raw):
    """The same table with no rows. The header keeps its columns and loses its count and its date."""
    head = struct.unpack("<H", raw[8:10])[0]
    return raw[:1] + bytes([94, 1, 1]) + bytes(4) + raw[8:head] + b"\x1a"

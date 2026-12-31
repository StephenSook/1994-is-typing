#!/usr/bin/env python3
"""Writes ../src/tables.rs from Python's own letter tables. Run it again after adding one.

Tables Python does not have live in extra.py beside this file, each with its source."""
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
PY = ["cp437", "cp737", "cp775", "cp850", "cp852", "cp855", "cp857", "cp858", "cp860", "cp861", "cp862", "cp863", "cp864", "cp865", "cp866", "cp869", "cp1125", "koi8_r", "koi8_u"]


def high(name):
    out = []
    for b in range(128, 256):
        try:
            out.append(bytes([b]).decode(name))
        except UnicodeDecodeError:
            out.append(None)
    return out


def rust(c):
    return "None" if c is None else f"Some('\\u{{{ord(c):x}}}')"


tables = [(n.replace("_", "-"), high(n)) for n in PY]
try:
    import extra
    tables += extra.TABLES
except ImportError:
    pass
lines = ["//! Written by gen/tables.py. Do not edit by hand.", "", "/// Bytes 128 to 255 of each table. None = this byte is no letter in it.", f"pub(crate) static HIGH: [(&str, [Option<char>; 128]); {len(tables)}] = ["]
for name, row in tables:
    assert len(row) == 128, name
    lines.append(f'    ("{name}", [')
    for i in range(0, 128, 8):
        lines.append("        " + ", ".join(rust(c) for c in row[i:i + 8]) + ",")
    lines.append("    ]),")
lines.append("];")
(HERE.parent / "src" / "tables.rs").write_text("\n".join(lines) + "\n", encoding="utf-8")
print(len(tables), "tables")

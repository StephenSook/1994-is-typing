#!/usr/bin/env python3
"""Writes ../src/tables.rs from Python's own letter tables. Run it again after adding one.

Tables Python does not have live in extra.py beside this file, each with its source."""
import pathlib

import extra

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
tables += extra.TABLES

# Do not publish even one new table without a complete outside list.
reference = {}
lists = [(HERE / f).read_text(encoding="ascii") for f in ("iconv.txt", "dosbox.txt")]
for line in "".join(lists).splitlines():
    name, *values = line.split()
    reference[name] = [None if v == "-" else chr(int(v, 16)) for v in values]
for name, row in tables:
    low = [extra.LOW.get((name, b), chr(b)) for b in range(128)]
    if low + row != reference.get(name):
        raise ValueError(f"{name}: missing reference or mismatched byte")

lines = ["//! Written by gen/tables.py. Do not edit by hand.", "", "/// Bytes 128 to 255 of each table. None = this byte is no letter in it.", f"pub(crate) static HIGH: [(&str, [Option<char>; 128]); {len(tables)}] = ["]
for name, row in tables:
    assert len(row) == 128, name
    lines.append(f'    ("{name}", [')
    for i in range(0, 128, 8):
        lines.append("        " + ", ".join(rust(c) for c in row[i:i + 8]) + ",")
    lines.append("    ]),")
lines.extend(["];", "", "pub(crate) fn printable(name: &str, byte: u8) -> char {", "    match (name, byte) {"])
for (name, byte), letter in extra.LOW.items():
    lines.append(f'        ("{name}", {byte:#x}) => \'\\u{{{ord(letter):x}}}\',')
lines.extend(["        _ => char::from(byte),", "    }", "}"])
(HERE.parent / "src" / "tables.rs").write_text("\n".join(lines) + "\n", encoding="utf-8")
print(len(tables), "tables")

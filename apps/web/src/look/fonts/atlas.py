#!/usr/bin/env python3
"""Turns the Spleen font files into what the page loads. No network, no package.

  python3 atlas.py                 writes public/fonts/spleen-*.png and look/crt/letters.json
  python3 atlas.py --check         says if a written file is not what this script would write
  python3 atlas.py --show 'ã►'     prints letters as dots, in all three sizes

In:  spleen/*.bdf.gz (the untouched files of release 2.3.0), own-letters.txt (letters Spleen lacks),
     crates/text/src/tables.rs (the letter tables, the same ones the machine uses).
Out: one 1-bit picture per size, 32 letters wide. Picture 0 is an empty box for a letter we cannot draw.
     letters.json: the letters in the order of the pictures, and what each byte of each table means."""
import gzip, hashlib, json, pathlib, re, struct, sys, zlib

HERE = pathlib.Path(__file__).resolve().parent
WEB = HERE.parents[2]
RUST = WEB.parents[1] / "crates/text/src"
SIZES = [(8, 16), (12, 24), (16, 32)]
ACROSS = 32
NONE = "\ufffd"


def spleen(w, h):
    """letter -> its rows as numbers, the leftmost dot in the highest of w bits"""
    out, code, rows = {}, None, None
    for line in gzip.decompress((HERE / f"spleen/spleen-{w}x{h}.bdf.gz").read_bytes()).decode().splitlines():
        if line.startswith("ENCODING "):
            code = int(line.split()[1])
        elif line.startswith("BBX "):
            assert line.split()[1:3] == [str(w), str(h)], line
        elif line == "BITMAP":
            rows = []
        elif line == "ENDCHAR":
            assert len(rows) == h
            out[chr(code)], rows = rows, None
        elif rows is not None:
            rows.append(int(line, 16) >> (len(line) * 4 - w))
    return out


def own(w, h):
    out, wide = {}, (w + 7) // 8 * 2
    for line in (HERE / "own-letters.txt").read_text(encoding="utf-8").splitlines():
        if line.startswith("#") or not line:
            continue
        code, letter, *sizes = line.split(" ")
        assert ord(letter) == int(code, 16), line[:8]
        hexes = sizes[SIZES.index((w, h))]
        assert len(hexes) == wide * h, line[:8]
        out[letter] = [int(hexes[i : i + wide], 16) >> (wide * 4 - w) for i in range(0, len(hexes), wide)]
    return out


def tables():
    """The tables as the Rust side has them, read from its own source."""
    src = (RUST / "tables.rs").read_text(encoding="utf-8")
    low = re.search(r"const LOW: \[char; 32\] = \[(.*?)\];", (RUST / "lib.rs").read_text(encoding="utf-8"), re.S)
    low = "".join(re.findall(r"'(.)'", low.group(1)))
    assert len(low) == 32
    # a few tables have another letter at a plain byte, such as the percent sign of cp864
    other = {}
    for name, byte, code in re.findall(r'\("([a-z0-9-]+)", 0x([0-9a-f]{2})\) => \'\\u\{([0-9a-f]+)\}\'', src):
        other.setdefault(name, {})[int(byte, 16)] = chr(int(code, 16))
    assert len(re.findall(r"\) => ", src)) == sum(map(len, other.values())), "a rule in printable() that this script cannot read"
    out = {}
    for name, body in re.findall(r'\("([a-z0-9-]+)", \[(.*?)\]\)', src, re.S):
        high = [chr(int(m, 16)) if m else NONE for m in re.findall(r"Some\('\\u\{([0-9a-f]+)\}'\)|None", body)]
        assert len(high) == 128, name
        sha = hashlib.sha256()
        for byte in range(256):
            c = other.get(name, {}).get(byte, chr(byte)) if 32 <= byte < 127 else high[byte - 128] if byte > 127 else NONE
            sha.update(struct.pack("<I", 0 if c == NONE else ord(c)))
        out[name] = {"high": "".join(high), "sha": sha.hexdigest()}
        if name in other:
            out[name]["other"] = other[name]
    return low, out


def picture(w, h, glyphs):
    """A 1-bit grey PNG. Unchanged rows cost little, so each row is written as it is (filter 0)."""
    down = -(-len(glyphs) // ACROSS)
    raw = bytearray()
    for row in range(down):
        line = (glyphs[row * ACROSS : (row + 1) * ACROSS] + [[0] * h] * ACROSS)[:ACROSS]
        for y in range(h):
            bits = 0
            for g in line:
                bits = bits << w | g[y]
            raw += b"\0" + bits.to_bytes(w * ACROSS // 8, "big")
    def part(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    head = struct.pack(">IIBBBBB", w * ACROSS, h * down, 1, 0, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", head) + part(b"IDAT", zlib.compress(bytes(raw), 9)) + part(b"IEND", b"")


def same(path, data):
    """Two PNG writers may pack the same dots differently, so pictures are compared unpacked."""
    if not path.is_file():
        return False
    old = path.read_bytes()
    if path.suffix != ".png":
        return old == data
    dots = lambda b: (b[:33], zlib.decompress(b[41 : 41 + int.from_bytes(b[33:37], "big")]))
    return dots(old) == dots(data)


def empty_box(w, h):
    side, top, bottom, thick = w // 8, h // 6, h - h // 5, w // 8
    full = (1 << (w - 2 * side)) - 1 << side
    hollow = full & ~(((1 << (w - 2 * side - 2 * thick)) - 1) << (side + thick))
    return [0 if y < top or y >= bottom else full if y < top + thick or y >= bottom - thick else hollow for y in range(h)]


def build():
    low, named = tables()
    needed = sorted(set(low + "⌂" + "".join(map(chr, range(32, 127))) + "".join(t["high"] + "".join(t.get("other", {}).values()) for t in named.values())) - {NONE})
    # Append Arabic so a cached picture still has the other letters in the same cells.
    needed.sort(key=lambda c: "\u0600" <= c <= "\u06ff" or "\ufe70" <= c <= "\ufeff")
    files, have = {}, None
    for w, h in SIZES:
        font, drawn = spleen(w, h), own(w, h)
        assert not set(font) & set(drawn), "Spleen has this letter now: take it out of own-letters.txt"
        assert set(drawn) <= set(needed), "no table needs this letter"
        both = {**font, **drawn}
        letters = [c for c in needed if c in both]
        assert have in (None, letters), "the sizes do not hold the same letters"
        have = letters
        files[WEB / f"public/fonts/spleen-{w}x{h}.png"] = picture(w, h, [empty_box(w, h)] + [both[c] for c in letters])
    index = {"across": ACROSS, "letters": "".join(have), "own": "".join(sorted(drawn)), "missing": "".join(c for c in needed if c not in have), "low": low, "tables": named}
    files[HERE.parent / "crt/letters.json"] = (json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    files[WEB / "public/fonts/SPLEEN-LICENSE.txt"] = (HERE / "spleen/LICENSE").read_bytes()
    return files, index


def show(text):
    for w, h in SIZES:
        both = {**spleen(w, h), **own(w, h)}
        for y in range(h):
            print("  ".join(format(both[c][y], f"0{w}b").replace("0", ".").replace("1", "#") for c in text if c in both))
        print()


if __name__ == "__main__":
    if "--show" in sys.argv:
        show(sys.argv[sys.argv.index("--show") + 1])
        sys.exit()
    files, index = build()
    stale = [p.name for p, data in files.items() if not same(p, data)]
    if "--check" in sys.argv:
        print("not up to date: " + ", ".join(stale) if stale else f"up to date: {len(files)} files")
        sys.exit(bool(stale))
    for path, data in files.items():
        path.write_bytes(data)
        print(f"{len(data):>6} bytes  {path.relative_to(WEB)}")
    print(f"{len(index['letters'])} letters, {len(index['own'])} of them our own, {len(index['missing'])} still missing: {index['missing']}")

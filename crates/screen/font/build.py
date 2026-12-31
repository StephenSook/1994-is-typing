"""Pack the pinned Spleen BDF bitmaps into transparent monochrome PNGs."""
import hashlib
import json
from pathlib import Path
import struct
import sys
import zlib

COLUMNS = 32
SOURCES = {
    8: "3be74111b39d48647a9a944528bd0bfaf0b926817cf85ff3746658c3f7532147",
    12: "79277299aef20f21d440aa34b989610d6500212f5690abe55dbc692416676a6f",
    16: "38d879369ce3b03733884cb1a89627fbc4b640022d998409f5fc8507eba12c9f",
}


def read(path, sha):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != sha:
        raise ValueError(f"Expected Spleen 2.3.0 for {path.name}")
    return data


def glyphs(path, width):
    font = read(path, SOURCES[width]).decode()
    result = {}
    for block in font.split("STARTCHAR ")[1:]:
        code = int(block.split("ENCODING ")[1].splitlines()[0])
        rows = block.split("BITMAP\n")[1].split("ENDCHAR")[0].splitlines()
        # BDF pads each row on the right to a whole number of bytes.
        result[code] = [int(row, 16) >> (-width % 8) for row in rows]
    return result


def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))


def png(font, width):
    height = 2 * width
    tiles = [font[code] for code in sorted(font)]
    tiles.extend([[0] * height] * (-len(tiles) % COLUMNS))
    pixels = bytearray()
    for start in range(0, len(tiles), COLUMNS):
        for y in range(height):
            row = 0
            for tile in tiles[start:start + COLUMNS]:
                row = (row << width) | tile[y]
            pixels.append(0)  # No filter on this scanline.
            pixels.extend(row.to_bytes(COLUMNS * width // 8, "big"))
    header = struct.pack(">IIBBBBB", width * COLUMNS, len(tiles) // COLUMNS * height, 1, 0, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"tRNS", b"\0\0")
            + chunk(b"IDAT", zlib.compress(pixels, 9)) + chunk(b"IEND", b""))


def build(source):
    files = {"LICENSE": read(source / "LICENSE", "f33fe8679d5b2abecc4f1313ce6c6bfa58262964de5f7bca146596a7318047af")}
    ratios = {}
    codes = None
    for width in SOURCES:
        name = f"spleen-{width}x{2 * width}"
        font = glyphs(source / (name + ".bdf"), width)
        if codes is not None and codes != sorted(font):
            raise ValueError("Font sizes disagree on code points")
        codes = sorted(font)
        files[name + ".png"] = png(font, width)
        ratios[f"{width / 8:g}"] = dict(file=name + ".png", width=width, height=2 * width, scale=1)
    ratios["3"] = dict(ratios["1.5"], scale=2)
    index = dict(columns=COLUMNS, ratios=ratios, codepoints=codes)
    files["sheet.json"] = (json.dumps(index, separators=(",", ":")) + "\n").encode()
    for name, data in files.items():
        Path(__file__).with_name(name).write_bytes(data)


if __name__ == "__main__":
    build(Path(sys.argv[1]))

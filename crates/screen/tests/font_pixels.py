"""Read the PNGs back into the same row format as the upstream bitmaps."""
import hashlib
import json
from pathlib import Path
import struct
import zlib

FONT = Path(__file__).resolve().parents[1] / "font"
# Spleen 2.3.0, measured from the original BDFs. In ascending order, hash
# each four-byte big-endian ENCODING followed by its unmodified BITMAP bytes.
EXPECTED = {
    8: "864278aa4915f0f1b0b8a4a705bef13d782796e80a6e69726cd8d0c72c250660",
    12: "12628448c38f89222462dc24a62dccfdcb7b94d8329c0191d6aff5543cb4af5d",
    16: "ae20a32ea1b8d734ce2d3de901717be1bd1d61bdf2914d58d01d1fd7ab2d7c79",
}


def pixels(path, width, height):
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) <= 12000
    chunks = {}
    at = 8
    while at < len(data):
        size, tag = struct.unpack_from(">I4s", data, at)
        end = at + 8 + size
        assert zlib.crc32(data[at + 4:end]) == int.from_bytes(data[end:end + 4], "big")
        chunks[tag] = data[at + 8:end]
        at = end + 4
    assert struct.unpack(">IIBBBBB", chunks[b"IHDR"]) == (width, height, 1, 0, 0, 0, 0)
    assert chunks[b"tRNS"] == b"\0\0" and chunks[b"IEND"] == b""
    raw = zlib.decompress(chunks[b"IDAT"])
    stride = 1 + width // 8
    assert len(raw) == stride * height
    assert not any(raw[::stride])
    return ["".join(f"{v:08b}" for v in raw[i + 1:i + stride]) for i in range(0, len(raw), stride)]


def check():
    index = json.loads((FONT / "sheet.json").read_text())
    codes = index["codepoints"]
    assert len(codes) == 1018 and codes == sorted(set(codes))
    assert set(map(ord, "Descrição não Çãüß│┐═")) <= set(codes)
    cols = index["columns"]
    for ratio, size in [("1", 8), ("1.5", 12), ("2", 16), ("3", 12)]:
        sheet = index["ratios"][ratio]
        width, height = sheet["width"], sheet["height"]
        assert (width, height) == (size, size * 2)
        assert width * sheet["scale"] == 8 * float(ratio)
        rows = pixels(FONT / sheet["file"], cols * width, ((len(codes) + cols - 1) // cols) * height)
        digest = hashlib.sha256()
        for i, code in enumerate(codes):
            digest.update(code.to_bytes(4, "big"))
            x, y = i % cols * width, i // cols * height
            for line in rows[y:y + height]:
                bits = line[x:x + width].ljust((width + 7) // 8 * 8, "0")
                digest.update(int(bits, 2).to_bytes(len(bits) // 8, "big"))
        assert digest.hexdigest() == EXPECTED[size], ratio


if __name__ == "__main__":
    check()

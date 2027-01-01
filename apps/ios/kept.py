#!/usr/bin/env python3
"""What iOS keeps of the app for the list of last apps, read from a real phone.

  python3 apps/ios/kept.py <folder for the pictures> <file.ktx> ...

Copy the files out of Library/SplashBoard/Snapshots in the app's own folder right after the app was left. Each one becomes a PNG to look at, and
a line says which rows of it are not one plain colour. With the cover only the app's name in the middle is not.

It needs Pillow and texture2ddecoder, which nothing else in this repo needs, so it is no part of the checks: run it by hand, for example with
`uv run --with pillow --with texture2ddecoder`. That decoder can hang on a picture, so each picture has its own process and 60 seconds.

An Apple .ktx holds parts with their length and their name. The picture is ASTC in blocks of 4 x 4 dots, and the blocks lie in tiles of
32 x 32 in Z order, after four bytes."""
import pathlib, struct, subprocess, sys

LIMIT = 60
TILE, BLOCK = 32, 16
PLAIN = bytes.fromhex("fcfdffffffffffff")  # A block of one colour begins like this.


def place(x, y):
    """Where the block lies in its tile."""
    return sum((x >> n & 1) << 2 * n | (y >> n & 1) << 2 * n + 1 for n in range(5))


def parts(data):
    if data[:8] != b"AAPL\r\n\x1a\n":
        raise SystemExit("this is no picture that iOS keeps")
    at, found = 8, {}
    while at + 8 <= len(data):
        length, name = struct.unpack("<I4s", data[at:at + 8])
        found[name] = data[at + 8:at + 8 + length]
        at += 8 + length
    return found


def one(out, file):
    from PIL import Image
    import texture2ddecoder

    found = parts(file.read_bytes())
    width, height = struct.unpack("<8I", found[b"HEAD"][:32])[6:8]
    wide, high = (width + 3) // 4, (height + 3) // 4
    across, blocks = (wide + TILE - 1) // TILE, found[b"astc"][4:]
    flat = b"".join(blocks[((y // TILE * across + x // TILE) * TILE * TILE + place(x % TILE, y % TILE)) * BLOCK:][:BLOCK] for y in range(high) for x in range(wide))
    if len(flat) != wide * high * BLOCK:
        raise SystemExit("the file is shorter than its picture")
    plain = sum(flat[n:n + 8] == PLAIN for n in range(0, len(flat), BLOCK))
    picture = Image.frombytes("RGBA", (width, height), texture2ddecoder.decode_astc(flat, width, height, 4, 4), "raw", "BGRA").convert("RGB")
    small = picture.convert("L").resize((width // 20, height // 20))
    dots = small.load()
    rows = [y for y in range(small.height) if any(abs(dots[x, y] - dots[0, 0]) > 12 for x in range(small.width))]
    picture.save(out / f"{file.stem}.png")
    print(f"{file.stem}: {width} x {height}, {plain} of {wide * high} blocks are plain, rows that are not: {f'{rows[0]} to {rows[-1]} of {small.height}' if rows else 'none'}")


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    out, files = pathlib.Path(sys.argv[1]), [pathlib.Path(name) for name in sys.argv[2:]]
    if len(files) == 1:
        return one(out, files[0])
    out.mkdir(parents=True, exist_ok=True)
    bad = 0
    for file in files:
        try:
            bad += subprocess.run([sys.executable, __file__, str(out), str(file)], timeout=LIMIT).returncode != 0
        except subprocess.TimeoutExpired:
            bad += 1
            print(f"{file.stem}: the decoder did not end in {LIMIT} seconds")
    if bad:
        raise SystemExit(f"{bad} of {len(files)} pictures could not be read")


main()

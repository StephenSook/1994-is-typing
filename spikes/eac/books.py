"""Rebuilds the whole book before and after each Camera 3 save with accents, checks both SHA-256, and prints what stands in the index by name.

  python3 spikes/eac/books.py            only check and print
  python3 spikes/eac/books.py FOLDER     and write both books of every save there, as FOLDER/<save>/before and FOLDER/<save>/after
"""
import hashlib
import json
import pathlib
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "programs/_tools"))
import dbf  # noqa: E402

SAVES = ROOT / "crates/check/tests/saves"


def book_sha(files):
    """As in crates/check: each name and each file with its length in front."""
    h = hashlib.sha256()
    for name in sorted(files):
        for part in (name.encode(), files[name]):
            h.update(len(part).to_bytes(8, "little") + part)
    return h.hexdigest()


def keys(raw):
    """Row number and key, in the order of the index. Camera 3 has one page of keys in each file, anything else stops here."""
    def page(at, size):
        kind, count = struct.unpack("<HH", raw[at : at + 4])
        assert kind & 2, "more than one page"
        mask, same, left, bits, same_bits, _, width = struct.unpack("<IBBBBBB", raw[at + 14 : at + 24])
        end, last, out = at + 512, b"", []
        for i in range(count):
            item = int.from_bytes(raw[at + 24 + i * width : at + 24 + (i + 1) * width], "little")
            dup, blank = item >> bits & same, item >> bits + same_bits & left
            fresh = size - dup - blank
            end -= fresh
            last = last[:dup] + raw[end : end + fresh]
            out.append((item & mask, last))
        return out

    ((head, _),) = page(struct.unpack("<I", raw[:4])[0], struct.unpack("<H", raw[12:14])[0])
    rule = raw[head + 512 :].split(b"\0")[0].decode("ascii")
    return rule, bool(raw[head + 14] & 1), page(struct.unpack("<I", raw[head : head + 4])[0], struct.unpack("<H", raw[head + 12 : head + 14])[0])


def main(folder=None):
    clean = {f.name: f.read_bytes() for f in (ROOT / "programs/camera3/book").iterdir()}
    books, seen = {}, {}
    told = json.loads((SAVES / "camera3-eac.json").read_text())["saves"]
    for name, about in sorted(told.items(), key=lambda s: (s[1]["on"] != "the clean book", s[0])):
        save = json.loads((SAVES / f"{name}.json").read_text())
        before = books.get(about["on"], clean)
        after = dict(before)
        for file, ranges in save["changes"].items():
            data = bytearray(after[file])
            for at, text in ranges:
                data[at : at + len(text) // 2] = bytes.fromhex(text)
            after[file] = bytes(data)
        assert book_sha(before) == save["parent"] == about["parent"] and book_sha(after) == save["sha"] == about["sha"], name
        books[name] = after
        rows = dbf.rows(after["SOCIOS.DBF"])
        rule, unique, index = keys(after["SOCIOS01.CDX"])
        typed, key = rows[-1][1]["NOME_SOCIO"].rstrip(b" "), dict(index).get(len(rows))
        print(name.removeprefix("camera3-eac-"), save["run"]["values"]["name"], typed.hex(), key.hex() if key is not None else "no key", f"{len(index)} keys of {len(rows)} rows", sep=" | ")
        for a, b in zip(typed, key or b""):
            seen.setdefault(a, set()).add(b)
        assert key is None or len(typed) == len(key), name
        if folder:
            for when, book in (("before", before), ("after", after)):
                out = pathlib.Path(folder) / name / when
                out.mkdir(parents=True, exist_ok=True)
                for file, data in book.items():
                    (out / file).write_bytes(data)
    print(f"{len(told)} saves, both books of each are right to the byte. {rule}, each key only once: {unique}")
    for a, b in sorted(seen.items()):
        if {a} != b:
            print(f"{a:02x} {bytes([a]).decode('cp860')} -> {' '.join(f'{x:02x} ' + bytes([x]).decode('cp860') for x in sorted(b))}")
    print("the same in the key:", " ".join(f"{a:02x} {bytes([a]).decode('cp860')}" for a, b in sorted(seen.items()) if {a} == b))


main(*sys.argv[1:])

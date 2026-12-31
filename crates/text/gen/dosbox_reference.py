#!/usr/bin/env python3
"""Read the DOSBox Staging 0.83.1 release tar.xz named on the command line.

Only read the four pinned text resources. Never extract or run the emulator.
This path uses neither Python's DOS codecs nor the tables in extra.py.
"""
from hashlib import sha256
from pathlib import Path
import sys
import tarfile

FILES = {
    "mapping/MAIN.TXT": "663fff311213c321fef78a6f921400a9153ebddf0654107098627500fc58a2f2",
    "mapping-unicode.org/CP_437.TXT": "6bad4dabcdf5940227c7d81fab130dcb18a77850b5d79de28b5dc4e047b0aaac",
    "mapping-unicode.org/CP_864.TXT": "113a62a7cdaba406cdf4091cf1f1e794387ee09a4d53f33b01c1178c35ec4f1b",
    "mapping-wikipedia.org/CP_3021.TXT": "c296c6dbb082a0eb38682483ba4de4132f64838107d74dd58d95d86fde48b691",
}


def resources(path):
    result = {}
    with tarfile.open(path, "r:xz") as archive:
        for member in archive:
            name = member.name.partition("/resources/")[2]
            if name not in FILES:
                continue
            if not member.isfile() or member.size > 200_000 or name in result:
                raise ValueError(name)
            data = archive.extractfile(member).read()
            if sha256(data).hexdigest() != FILES[name]:
                raise ValueError(f"unexpected version of {name}")
            result[name] = data.decode("utf-8")
    if result.keys() != FILES.keys():
        raise ValueError("missing DOSBox mapping files")
    return result


def entries(text):
    result = {}
    for line in text.splitlines():
        if line.startswith("0x"):
            byte, value, *_ = line.split()
            result[int(byte, 16)] = f"{int(value, 16):04x}" if value.startswith("0x") else "-"
    return result


def generate(files):
    main = files["mapping/MAIN.TXT"]
    base = entries(files["mapping-unicode.org/CP_437.TXT"])
    arabic = entries(files["mapping-unicode.org/CP_864.TXT"])
    mik = entries(files["mapping-wikipedia.org/CP_3021.TXT"])
    rows = {}
    for name, page in [("mazovia", 667), ("kamenicky", 867), ("cwi-2", 3845), ("cp864-dosbox", 864)]:
        section = main.split(f"\nCODEPAGE {page} #", 1)[1].split("\nEXTENDS ", 1)[0]
        rows[name] = (arabic if page == 864 else base) | entries(section)
    rows["mik"] = {b: base[b] for b in range(128)} | mik
    return "".join(name + " " + " ".join(row[b] for b in range(256)) + "\n" for name, row in rows.items())


if __name__ == "__main__":
    output = generate(resources(sys.argv[1]))
    Path(__file__).with_name("dosbox.txt").write_text(output, encoding="ascii")

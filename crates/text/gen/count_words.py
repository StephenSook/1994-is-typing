#!/usr/bin/env python3
"""Count exact byte strings in Clipper source and executables, without running them.

Run with the SCCV, Camera3 and fluxo-caixa folders in that order for counts.json.
Use --libraries separately to measure shared library text. A source hit and a
compiled hit can come from the same line. These are not counts of records.
"""
import argparse
import json
import os
from pathlib import Path

LABELS = {
    "sccv-untrusted": "sccv",
    "untrusted-camera3": "camera3",
    "fluxo-caixa-clipper": "fluxo-caixa",
}
WORDS = ("não", "DESCRIÇÃO", "Descrição")
TABLES = ("cp850", "cp860")


def files(folder, extensions):
    with os.scandir(folder) as entries:
        for entry in entries:
            if entry.is_dir(follow_symlinks=False):
                if entry.name != ".git":
                    yield from files(entry.path, extensions)
            elif entry.is_file(follow_symlinks=False) and Path(entry.name).suffix.lower() in extensions:
                yield Path(entry.path)


def count_folder(folder, extensions):
    counts = {table: dict.fromkeys(WORDS, 0) for table in TABLES}
    needles = [(table, word, word.encode(table)) for table in TABLES for word in WORDS]
    seen = False
    if folder.is_symlink():
        raise ValueError("expected a directory, not a link")
    for path in files(folder, extensions):
        data = path.read_bytes()
        seen = True
        for table, word, needle in needles:
            counts[table][word] += data.count(needle)
    if not seen:
        raise ValueError("no matching files")
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folders", type=Path, nargs="+")
    parser.add_argument("--libraries", action="store_true", help="count .lib instead of .prg and .exe")
    args = parser.parse_args()
    extensions = {".lib"} if args.libraries else {".prg", ".exe"}
    result = {}
    for i, folder in enumerate(args.folders, 1):
        label = LABELS.get(folder.name, f"folder{i}")
        if label in result:
            parser.error("duplicate program")
        try:
            result[label] = count_folder(folder, extensions)
        except OSError:
            parser.error(f"{label}: cannot read input")
        except ValueError as error:
            parser.error(f"{label}: {error}")
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

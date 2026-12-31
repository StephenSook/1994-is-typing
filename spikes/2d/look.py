"""The second pair of eyes: did a record land? look.py <folder before> <folder of one copy, or of a whole run>...

It shares no code with the script under test. It never prints what is in a record, only the numbers the script typed,
because the old data may hold names of real people.
"""
import os, pathlib, struct, sys

TYPED = [f"{7 + i % 3}{3100 + i * 37}".encode() for i in range(200)]  # every number the script can type


def table(raw):
    """(size of the head, size of a row, the rows as bytes) of a dBase table, or None."""
    if len(raw) < 66 or raw[0] & 7 not in (0, 3, 5):
        return None
    count, head, size = struct.unpack("<IHH", raw[4:12])
    if not (66 <= head <= len(raw) and (head - 32) % 32 in (1, 2, 8) or (head - 32 - 263) % 32 == 1) or size < 2 or head + count * size > len(raw) + 1:
        return None
    return head, size, [raw[head + i * size : head + (i + 1) * size] for i in range(count)]


def inside(new, old):
    """Numbers that stand in the new bytes and stood nowhere in the old ones."""
    return [n.decode() for n in TYPED if n in new and n not in old]


def compare(before, after):
    """One line for each data file that changed."""
    out = []
    for path in sorted(p for p in after.rglob("*") if p.is_file()):
        name = path.relative_to(after).as_posix()
        was, now = (before / name).read_bytes() if (before / name).is_file() else b"", path.read_bytes()
        if was == now:
            continue
        a, b = table(was), table(now)
        if b and (a or not was):
            old, new = (a[2] if a else []), b[2]
            changed = sum(x != y for x, y in zip(old, new)) + max(0, len(old) - len(new))
            # A star in the first byte of a row means: deleted. The first version of this file did not look at it (docs/spikes/2d.md).
            holds = [inside(r, was) for r in new[len(old):]]
            live = [r[:1] != b"*" for r in new[len(old):]]
            filled = [inside(y, was) for x, y in zip(old, new) if x != y]
            out.append(dict(file=name, kind="dBase", rows=[len(old), len(new)], old_rows_changed=changed, numbers_in_new_rows=holds, new_rows_live=live, landed=not changed and live.count(True) == 1 and len(holds[live.index(True)]) >= 2, numbers_in_changed_rows=[f for f in filled if f]))
        else:
            diff = [i for i in range(min(len(was), len(now))) if was[i] != now[i]]
            out.append(dict(file=name, kind="other", size=[len(was), len(now)], old_bytes_changed=len(diff), first_and_last=[diff[0], diff[-1]] if diff else None,
                            numbers_in_added_bytes=inside(now[len(was):], was), numbers_anywhere=inside(now, was)))
    return out


if __name__ == "__main__":
    before = pathlib.Path(sys.argv[1])
    for arg in map(pathlib.Path, sys.argv[2:]):
        for copy in [arg] if (arg / "after").is_dir() else sorted(p for p in arg.iterdir() if (p / "after").is_dir()):
            print(f"== {arg.name}/{copy.name}")
            for line in compare(before, copy / "after"):
                holds = line.get("numbers_in_new_rows") or line.get("numbers_in_changed_rows") or line.get("numbers_anywhere")
                if holds or os.environ.get("ALL"):
                    print("  ", line)

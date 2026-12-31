"""Takes the values of the sealed program's old records out of a log before it enters the repo.

clean.py <sealed folder> <log> <cleaned log>. Each value becomes "[old record, N letters]". It prints counts only.
"""
import pathlib, re, struct, sys

sealed, log, out = map(pathlib.Path, sys.argv[1:4])
values = set()
for f in sealed.glob("*.DBF"):
    raw = f.read_bytes()
    count, head, size = struct.unpack("<IHH", raw[4:12])
    widths, at = [], 32
    while raw[at] != 13:
        widths.append((chr(raw[at + 11]), raw[at + 16]))
        at += 32
    for i in range(count):
        p = head + i * size + 1
        for kind, n in widths:
            v = raw[p : p + n].decode("cp850").strip()
            p += n
            if kind == "C" and len(v) >= 3 and re.search("[A-Za-z]{3}", v):
                values.add(v)
text, done = log.read_text(encoding="utf8"), 0
for v in sorted(values, key=len, reverse=True):
    # a code that stands right before the name comes from the same old record
    text, n = re.subn(r"(?:(?<= )\d{1,3} +)?" + r"\s+".join(map(re.escape, v.split())), f"[old record, {len(v)} letters]", text)
    done += n
text, words = re.subn(r"""["']words at the end \[.*?\](["'])""", r"'words of the screen, taken out'", text)
out.write_text(text, encoding="utf8")
print("old values:", len(values), "replaced:", done, "lists of screen words taken out:", words)

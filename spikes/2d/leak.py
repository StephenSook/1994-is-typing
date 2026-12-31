"""Did anything from the sealed program's own data get into this branch? leak.py <sealed folder> <first commit to leave out>

Takes every value out of its tables, its text and print files and the ZIP files inside it, and looks for them in every
version of every file this branch ever committed (names and messages too), and in the files not yet committed.
It prints counts, columns, commits and file names. It never prints a value.
Two ways to look: the whole value, and each single word of it with 4 letters or more. A word can also be a plain word.
"""
import io, pathlib, re, struct, subprocess, sys, unicodedata, zipfile

plain = lambda t: " ".join(re.sub(r"[^a-z0-9]+", " ", "".join(c for c in unicodedata.normalize("NFD", t.lower()) if not unicodedata.combining(c))).split())
sh = lambda *a: subprocess.run(a, capture_output=True, check=True).stdout
values, unread = {}, []  # plain value -> where it came from


def take(name, raw, inside=""):
    low = name.lower()
    if low.endswith(".zip"):
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            for i in z.infolist():
                try:
                    take(i.filename, z.read(i), f"{pathlib.PurePath(name).name}/")
                except (RuntimeError, NotImplementedError, zipfile.BadZipFile):
                    unread.append("a file in a zip")
    elif low.endswith(".dbf"):
        count, head, size = struct.unpack("<IHH", raw[4:12])
        cols, at = [], 32
        while raw[at] != 13:
            cols.append((raw[at : at + 11].split(b"\0")[0].decode("latin1"), chr(raw[at + 11]), raw[at + 16]))
            at += 32
        for i in range(max(count, (len(raw) - head) // size)):  # rows past the count too
            row, p = raw[head + i * size : head + (i + 1) * size], 1
            for k, kind, n in cols:
                v = plain(row[p : p + n].decode("cp850"))
                p += n
                if len(v) >= 3 and kind in "CM" and re.search("[a-z]{3}|[0-9]{5}", v):
                    values.setdefault(v, f"{inside}{pathlib.PurePath(name).name}:{k}")
    elif low.endswith((".prn", ".txt")) and not low.endswith("notes.txt"):
        for line in raw.decode("cp850").splitlines():
            for part in re.split(r"\s{2,}|[│║|;,\t]", line):
                v = plain(part)
                if len(v) >= 6 and re.search("[a-z]{3}", v):
                    values.setdefault(v, f"{inside}{pathlib.PurePath(name).name}:line")


sealed, base = pathlib.Path(sys.argv[1]), sys.argv[2]
for f in sorted(sealed.rglob("*")):
    if f.is_file():
        take(f.name, f.read_bytes())
sources = {}
for v, w in values.items():
    sources[w] = sources.get(w, 0) + 1
print("values looked for:", len(values), "from", sources, "not readable:", len(unread))
words = {w: src for v, src in values.items() for w in v.split() if len(w) >= 4 and w.isalpha()}


def hits(text):
    t = f" {plain(text)} "
    return {v for v in values if v not in own_values and f" {v} " in t}, {w for w in words if w not in own_words and f" {w} " in t}


# What stands in the program file itself is a word of the program and not of a record. (Clipper keeps its texts readable.)
own = next((plain(f.read_bytes().decode("cp850")) for f in sealed.glob("*.EXE")), "")
own_values = {v for v in values if f" {v} " in f" {own} "}
own_words = {w for w in words if f" {w} " in f" {own} "}
print("left out, words of the program itself:", len(own_values), "values,", len(own_words), "words, of them in a column with names of people:", sum("ATLETI" in values[v] for v in own_values), "and", sum("ATLETI" in words[w] for w in own_words))
first = next(v for v in values if v not in own_values)
print("control, a planted value is found:", bool(hits(f"x {first.upper()} y")[0]), "  a clean line is not:", not hits("zzzz qqqq")[0])


def report(where, name, data):
    text = data.decode("utf8", "replace")
    whole, single = hits(text)
    if whole or single:
        by = {}
        for v in whole:
            by[values[v]] = by.get(values[v], 0) + 1
        ones = {}
        for w in single:
            ones[words[w]] = ones.get(words[w], 0) + 1
        print(f"  {where} {name}: whole values {len(whole)} {by}, single words {len(single)} {ones}")
    return bool(whole)


seen, pictures = 0, 0
for commit in sh("git", "rev-list", "--reverse", f"{base}..HEAD").decode().split():
    report(commit[:7], "(message)", sh("git", "log", "-1", "--format=%B", commit))
    for name in sh("git", "diff-tree", "--no-commit-id", "--name-only", "--diff-filter=AM", "-r", commit).decode().splitlines():
        body = sh("git", "show", f"{commit}:{name}")
        seen += 1
        pictures += name.lower().endswith((".png", ".jpg", ".gif", ".webp"))
        report(commit[:7], name, body)
for name in sh("git", "ls-files", "--modified", "--others", "--exclude-standard").decode().splitlines():
    seen += 1
    report("not committed", name, pathlib.Path(name).read_bytes())
print("file versions looked at:", seen, "pictures among them:", pictures)

english = pathlib.Path("/usr/share/dict/words")
if english.is_file() and "--english" in sys.argv:
    known = {w.strip().lower() for w in open(english)}
    for name in sys.argv[sys.argv.index("--english") + 1 :]:
        single = hits(pathlib.Path(name).read_text())[1]
        print(name, "single words", len(single), "of them plain English words", len(single & known))

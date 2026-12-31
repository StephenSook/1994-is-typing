"""An independent look at the head book. It shares no code with the runner or with the checker.

It reads the stored copy, the data file and the index byte by byte, and trusts nobody's report.
"""
import hashlib, struct

DATA, INDEX = "CVBCLIEN.DBF", "CVICLI1.NTX"
COLUMNS = {"name": "NOMCLI", "address": "ENDCLI", "city": "CIDCLI", "postcode": "CEPCLI", "state": "UFCLI", "phone": "TELCLI", "rg": "RGCLI",
           "cic": "CICCLI", "birthday": "NASCLI", "since": "DATCLI", "plan": "CONSOR"}


def read_copy(path, want_sha):
    raw = path.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == want_sha, "the stored copy is not the one the database names"
    names, at = [], 0
    while at < len(raw):
        (size,) = struct.unpack_from("<Q", raw, at)
        names.append(raw[at + 8 : at + 8 + size])
        at += 8 + size
    assert at == len(raw), "the stored copy is cut short"
    return dict(zip((n.decode() for n in names[::2]), names[1::2], strict=True))


def records(data):
    """The raw records, and where each column sits in one."""
    count, start, width = struct.unpack_from("<IHH", data, 4)
    assert len(data) == start + count * width + 1 and data[-1] == 26, "the data file has a wrong size"
    columns, at, i = {}, 1, 32
    while data[i] != 13:
        columns[data[i : i + 11].rstrip(b"\0").decode()] = (at, data[i + 16], chr(data[i + 11]))
        at, i = at + data[i + 16], i + 32
    assert at == width
    return [data[start + i * width : start + (i + 1) * width] for i in range(count)], columns


def index_entries(data):
    """Every (key, record number) of a Clipper index, in order."""
    root, = struct.unpack_from("<I", data, 4)
    item, size, _, most = struct.unpack_from("<HHHH", data, 12)

    def walk(page):
        count, = struct.unpack_from("<H", data, page)
        assert count <= most
        for n in range(count + 1):
            at = page + struct.unpack_from("<H", data, page + 2 + 2 * n)[0]
            left, number = struct.unpack_from("<II", data, at)
            if left:
                yield from walk(left)
            if n < count:
                yield data[at + 8 : at + 8 + size], number

    assert item == size + 8
    return list(walk(root))


def expected(values, columns, width, code):
    """The one record this request must become, built from the request alone. The code is taken as found."""
    row = bytearray(b" " * width)
    row[1:6] = code
    for key, value in values.items():
        at, size, kind = columns[COLUMNS[key]]
        text = value.encode("cp860")
        row[at : at + size] = text.rjust(size) if kind == "N" else text.ljust(size)
    return bytes(row)


def look(first, head, jobs):
    """`first` and `head` are books, `jobs` is {id: values}. Gives back how often each asked record is there, and every problem."""
    problems = []
    old, columns = records(first[DATA])
    now, columns_now = records(head[DATA])
    if columns != columns_now or first[DATA][8:12] != head[DATA][8:12]:
        problems.append("the layout of the data file changed")
    if now[: len(old)] != old:
        problems.append("an old record is not byte for byte the same")
    if sorted(first) != sorted(head):
        problems.append("a file came or went")
    problems += [f"{n} changed" for n in first if n not in (DATA, INDEX) and first[n] != head.get(n)]
    added, times = now[len(old) :], {}
    at, size, _ = columns["NOMCLI"]
    for job, values in jobs.items():
        # Count by the name first, so a second copy with one wrong field is still seen as a double.
        same_name = [r for r in now if r[at : at + size].rstrip() == values["name"].encode("cp860")]
        times[job] = len(same_name)
        if any(r != expected(values, columns, len(r), r[1:6]) for r in same_name):
            problems.append(f"the record of {values['name']} is not byte for byte what was asked")
    if len(added) != sum(times.values()):
        problems.append(f"{len(added)} new records, and {sum(times.values())} of them were asked for")
    codes = [r[1:6] for r in now]
    if len(set(codes)) != len(codes):
        problems.append("two records have the same code")
    want = sorted((code.replace(b" ", b"0"), n) for n, code in enumerate(codes, 1))  # Clipper fills a number with zeros here
    if index_entries(head[INDEX]) != want:
        problems.append("the index does not lead to every record exactly once")
    return times, problems

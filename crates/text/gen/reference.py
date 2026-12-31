#!/usr/bin/env python3
"""Write Mac iconv's Unicode values in byte order. A dash means undefined."""
from pathlib import Path
from subprocess import run

NAMES = """cp437 cp737 cp775 cp850 cp852 cp855 cp857 cp858 cp860 cp861
cp862 cp863 cp864 cp865 cp866 cp869 cp1125 koi8-r koi8-u""".split()


def row(name):
    # iconv stops at the first illegal byte. Resume just after that byte.
    data = bytes(range(256))
    values = []
    while data:
        result = run(["/usr/bin/iconv", "-f", name, "-t", "UTF-8"],
                     input=data, capture_output=True, env={"LC_ALL": "C"})
        chars = result.stdout.decode("utf-8")
        values.extend(f"{ord(c):04x}" for c in chars)
        data = data[len(chars):]
        if result.returncode:
            if not data or b"Illegal byte sequence" not in result.stderr:
                result.check_returncode()
            values.append("-")
            data = data[1:]
        elif data:
            raise ValueError(f"{name}: short conversion")
    if len(values) != 256 or values[65] != "0041" or "fffd" in values:
        raise ValueError(f"{name}: invalid conversion")
    return " ".join([name, *values]) + "\n"


if __name__ == "__main__":
    output = "".join(row(name) for name in NAMES)
    Path(__file__).with_name("iconv.txt").write_text(output, encoding="ascii")

"""One hash for a whole folder. It prints one number and never a file name. one_number.py <folder>"""
import hashlib, os, sys

parts = []
for folder, _, names in os.walk(sys.argv[1]):
    for name in names:
        path = os.path.join(folder, name)
        body = os.readlink(path).encode() if os.path.islink(path) else open(path, "rb").read()
        where = os.path.relpath(path, sys.argv[1]).encode()
        parts.append(hashlib.sha256(len(where).to_bytes(8, "big") + where + body).digest())
assert parts, "the folder is empty"
print(hashlib.sha256(b"".join(sorted(parts))).hexdigest())

"""Starts a program again on a saved folder and asks: does it show the numbers the script typed? Runs in the container.

reopen.py <start-up file> <program> <key>... A key that starts with = is typed. It prints only the script's own numbers
that stand on the screen, and where. Never the screen: old records can hold real people.
"""
import json, re, sys, time

sys.path[:0] = ["/s/2a"]
from old import Old

one = json.load(open(sys.argv[1], encoding="utf8"))[sys.argv[2]]
TYPED = {f"{7 + i % 3}{3100 + i * 37}" for i in range(200)}
p = Old("/prog", one["lines"], one["letters"], {"machine": "svga_s3", **one["conf"]}, helper="/opt/x")
time.sleep(4)
for k in sys.argv[3:]:
    if k == "WAIT":
        time.sleep(2)
    elif k.startswith("="):
        p.type(k[1:], wait=0.4)
    else:
        p.press(k, wait=0.7)
time.sleep(1)
seen = [(n, r, line.index(n)) for r, line in enumerate(p.text()) for n in re.findall(r"\d{5}", line) if n in TYPED]
print(sys.argv[2], "numbers of ours on the program's own screen:", len(seen), seen)
p.stop()

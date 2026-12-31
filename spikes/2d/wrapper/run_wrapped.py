"""Runs in the container. run_wrapped.py <script> <program> <start-up file> [script's own hash]

Tells the script where a program is, then starts the script as its own main program, with its own arguments.
"""
import hashlib, json, os, runpy, sys

script, name, table = sys.argv[1:4]
body = open(script, "rb").read()
print("SCRIPT", hashlib.sha256(body).hexdigest(), flush=True)
sys.path[:0] = [os.path.dirname(script), "/s/2a"]
one = json.load(open(table, encoding="utf8"))[name]
import find7, lib

cp = f"cp{one['letters']}"
lib.SETTINGS[cp] = one["conf"]
find7.P[name] = (lambda: lib.folder("/prog"), one["lines"], cp)
sys.argv = [script, name, json.dumps(one["startKeys"]), json.dumps(one["menuChoice"])]
runpy.run_path(script, run_name="__main__")

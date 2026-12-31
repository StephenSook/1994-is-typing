"""Type one invented customer into SCCV and keep the real screen after each step."""
import base64, json, os, sys, time
from old import Old

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
p = Old("/p/sccv-untrusted", ["set CLIPPER=F40", "SCCV.EXE"], 860, {"keyboard_layout": "po 860"})
number = 0


def keep(name, note):
    global number
    number += 1
    f = p.frame()
    json.dump({"program": "sccv", "rows": f["rows"], "cols": f["cols"], "cells": base64.b64encode(f["cells"]).decode(),
               "colours": base64.b64encode(f["colours"]).decode(), "cursor": f["cursor"], "table": "cp860", "note": note},
              open(f"{OUT}/{number:02d}-{name}.json", "w"), indent=1)
    print(f"{number:02d}-{name} cursor {f['cursor']} {note}")


assert p.wait_for("Clientes"), "no main menu"
time.sleep(0.4)
keep("main-menu", "the main menu, first screen after the start")
p.press("Enter", wait=0.5)
keep("form-empty", "the customer form before a code is typed")
p.type("901", wait=0.1)
keep("code-typed", "code 901 typed")
p.press("Enter", wait=0.4)
keep("question-new-code", "the program asks: new code, register it?")
p.type("S", wait=0.4)
keep("form-open", "the empty form, ready for a new customer")
for i, ch in enumerate("SAMPLE, Maria", 1):
    p.type(ch, wait=0.06)
    keep(f"name-key-{i:02d}", f"key {i} of 13 in the name box")
boxes = [("name", "", True), ("address", "12 Rua do Exemplo", True), ("city", "Campinas", True), ("postcode", "13010000", False),
         ("state", "SP", False), ("phone", "00195550101", None), ("rg", "1112223334", None), ("cic", "11122233344000", None),
         ("birthday", "140361", False), ("today", "", True)]
for name, value, enter in boxes:
    p.type(value, wait=0.1)
    row = p.frame()["cursor"]
    print(name, "cursor after typing", row)
    if enter:
        p.press("Enter", wait=0.15)
    keep(f"box-{name}", f"after the box {name}")
p.show("before consorcio")
p.type("N", wait=0.4)
keep("question-correct", "the program asks: is the data correct?")
p.show("save question")
p.type("S", wait=0.6)
keep("question-again", "after saving, the program asks: go on?")
p.show("after save")
p.type("N", wait=0.6)
keep("menu-again", "back at the main menu")
p.show("end")
p.stop()
raw = open(p.work + "/CVBCLIEN.DBF", "rb").read()
print("rows", int.from_bytes(raw[4:8], "little"), raw[-138:].decode("cp860"))

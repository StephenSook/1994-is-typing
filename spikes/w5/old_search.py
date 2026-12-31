"""Does the old program's own search find a name with an accent that we typed? Camera 3, 1992. Runs in the emulator container.

It adds one invented member, goes to the end of the program's list of names, and searches with F4.
The bar must land on that member. The same search with a name that nobody has must not.
"""
import sys

sys.path[:0] = ["/s/2a", "/t"]
from people import check_digits
from run_map import Typist, sample
from shops import whole

NAME = "SAMPLE, ÍRIS ASSUNÇÃO"
t = Typist("/m/camera3", whole("camera3"))
p = t.p
values = {**sample("camera3"), "name": NAME}
values["cpf"] = values["cpf"][:9] + check_digits(values["cpf"][:9])


def row():
    return p.text()[p.cursor()[0]].strip("║ ").split("│")[0].strip()


def search(words):
    """Where the bar stands after a search from the end of the list."""
    p.press("End", wait=0.2)
    p.type("F", wait=0.8)
    before = row()
    assert "VITOR" in before, before
    p.press("F4", wait=0.4)
    assert p.wait_for("Nome do S", 3), "no search"
    p.type(words, wait=0.4)
    p.press("Enter", wait=1)
    return row()


t.open_form()
t.fill(values)
t.save()
p.press("Down", wait=0.6)
p.press("Down", wait=0.6)
p.press("Enter", wait=0.8)
assert p.wait_for("Consulta por Nome", 3), "no list of searches"
p.press("Down", wait=0.6)
p.press("Enter", wait=1)
found = {words: search(words) for words in (NAME[:12], "SAMPLE, ÓRIS", "SAMPLE, IRIS")}
p.stop()
ok = found[NAME[:12]] == NAME and found["SAMPLE, ÓRIS"] != NAME
print("PASS" if ok else "FAIL", f"accented_name_found_by_old_search [camera3]: {found}")
sys.exit(not ok)

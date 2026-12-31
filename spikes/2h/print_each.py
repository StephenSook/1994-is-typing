"""Print one real thing from each program, on its clean book. print_each.py <program> <book folder> <helper folder or -> [out folder]

The records and the shop are invented. What comes out of the helper is written as bytes to <out>/<program>.prn.
"""
import os, shutil, sys, time

sys.path[:0] = ["/s/2a", "/s/2h"]
import shops
from old import Old
from paper import Paper, lines

NAME, BOOK, HELPER = sys.argv[1:4]
OUT = sys.argv[4] if len(sys.argv) > 4 else None
spec = shops.PROGRAMS[NAME]
p = Old(BOOK, spec["start"], spec["letters"], spec["conf"], helper=None if HELPER == "-" else HELPER)
paper = Paper(p) if HELPER != "-" else None


def sccv():
    """Customers, Relatorio, Ambos, IMPRESSORA: its list of customers."""
    assert p.wait_for("Clientes")
    p.press("Down", "Down", "Enter", wait=0.3)
    assert p.wait_for("Consorciados")
    p.press("Down", "Down", "Enter", wait=0.3)
    assert p.wait_for("IMPRESSORA")
    p.press("Down", "Enter", wait=0.3)
    return ["Final da Listagem", "VERIFIQUE A IMPRESSORA"], ["Enter"]


def camera3():
    """One film, then a rental. The receipt is printed right after the rental is stored."""
    assert p.wait_for("DIGITE A SENHA", 20) and p.cursor_in((22, 46, 6))
    p.type("MASTER")
    assert p.wait_for("MOVIMENTOS")
    time.sleep(0.5)
    p.press("Right", "Right", wait=0.6)
    assert p.wait_for("Inclui Fita")
    p.press("Enter", wait=0.3)
    for at, text in (((7, 19, 40), "SAMPLE FILM ONE"), ((7, 69, 9), "DR"), ((8, 19, 40), "SAMPLE FILM ONE"), ((8, 76, 2), "SA"), ((9, 19, 40), "SAMPLE ACTOR"),
                     ((9, 75, 3), "BRA"), ((10, 19, 35), "SAMPLE DIRECTOR"), ((10, 74, 4), "1990"), ((11, 19, 40), "SAMPLE SUPPLIER"), ((11, 76, 2), "02")):
        p.fill(at, text)
    time.sleep(0.3)
    p.press("CtrlW", wait=0.4)
    assert p.wait_for("Confirmar", 4), p.show("no question after the film")
    p.press("Enter", wait=0.6)
    p.press("Right", "Enter", wait=0.6)
    p.press("Left", "Left", wait=0.6)
    p.press("Enter", wait=1)
    p.fill((4, 6, 6), "1")
    p.fill((4, 31, 5), "1")
    time.sleep(0.4)
    p.press("Enter", wait=0.4)
    p.fill((6, 55, 2), "01")
    time.sleep(0.3)
    p.press("Enter", wait=0.4)
    p.fill((10, 8, 7), "DR0001")
    time.sleep(0.3)
    p.press("CtrlW", wait=0.5)
    assert p.wait_for("Confirmar", 4), p.show("no question after the rental")
    p.press("Enter")
    assert p.wait_for("Pagamento na Sa", 4), "no question about the money"
    p.press("Enter")
    assert p.wait_for("Prepare a Impressora", 4), "no question about the printer"
    p.press("Enter", wait=0.6)
    return [], []


said, after = globals()[NAME]()
if paper:
    got = paper.wait(limit=12)
    print(f"caught {len(got)} bytes, {paper.counts()}")
    for row in lines(got, p.letters):
        print("  #", row)
    if OUT:
        open(f"{OUT}/{NAME}.prn", "wb").write(got)
print("the program says:", [w for w in said if p.wait_for(w, 3)])
p.press(*after, wait=0.4)
p.show("after printing")
print("still running:", p.proc.poll() is None and "C:\\>" not in " ".join(p.text()[-3:]))
p.stop()

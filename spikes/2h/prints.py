"""How each program prints one real thing on its clean book. All records and shops are invented.

Each function takes the running program, saves a record where the print needs one, prints, and gives back the words
the program shows when it is done.
"""
import sys, time

sys.path[:0] = ["/s/2a", "/s/2h"]
import shops


def sccv(p):
    """Customers, Relatorio, Ambos, IMPRESSORA: its list of customers."""
    assert p.wait_for("Clientes")
    p.press("Down", "Down", "Enter", wait=0.3)
    assert p.wait_for("Consorciados")
    p.press("Down", "Down", "Enter", wait=0.3)
    assert p.wait_for("IMPRESSORA")
    p.press("Down", "Enter", wait=0.3)
    return ["Final da Listagem", "VERIFIQUE A IMPRESSORA"]


def camera3(p):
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
    return ["DESEJA", "Impressora N"]


def alankar(p):
    """One trip sheet, saved. Then the bill register: it writes the bill to TEMP.PRN by itself, and F2 prints it."""
    assert p.wait_for("CONFIRMATORY")
    p.press("Enter", wait=0.6)
    boxes_ok(p)
    p.press("Insert", wait=0.5)
    p.type("1")
    p.press("Enter", "Enter", wait=0.2)
    for text in ("SAMPLE DRIVER", "TN-01-0001", "MISC", "SAMPLE, ANIL MANGO", "AMB", "1040"):
        p.type(text)
        p.press("Enter", wait=0.3)
    p.type("1400", wait=0.2)
    p.type("1000")
    p.press("Enter", wait=0.2)
    p.type("1000", wait=0.2)
    p.press("Enter", "Enter", "Enter", wait=0.2)
    p.type("50")
    p.press("Enter", "Enter", "Enter", wait=0.2)
    assert p.wait_for("type of travel"), p.show("no question about the travel")
    p.press("Enter", wait=0.4)
    assert p.wait_for("[Save]"), p.show("no save question")
    p.press("Right", "Enter", wait=0.6)
    boxes_ok(p)
    p.press("Esc", wait=0.8)
    p.press("Down", "Enter", wait=0.3)
    assert p.wait_for("Bill Register"), p.show("no bill register")
    boxes_ok(p)
    time.sleep(0.5)
    p.press("F2", wait=0.5)
    assert p.wait_for("[This Bill]", 3), p.show("no print question")
    p.press("Enter", wait=0.5)
    return ["FINISHED PRINTING", "PRINTER NOT READY"]


def boxes_ok(p):
    """It makes a missing table by itself and says so in a box with [Ok]."""
    while p.wait_for("not found", 0.6):
        p.press("Enter", wait=0.6)


def dhpos(p):
    """One sale of one SAMPLE TEA CUP, paid in cash with 5.00. The receipt goes to its FILE: port."""
    shops.main_menu(p)
    p.type("1", wait=0.4)
    p.press("Enter", wait=0.8)
    assert p.wait_for("PURCHASE #"), "no sale"
    p.type("900001", wait=0.2)
    p.press("Enter", wait=0.5)
    assert "SAMPLE TEA CUP" in p.text()[1], p.show("the thing is not on the first line")
    p.type("+", wait=0.8)
    assert p.wait_for("TOTAL DUE"), "no total"
    p.type("1", wait=0.4)
    p.press("Enter", wait=0.8)
    p.type("500", wait=0.3)
    p.press("Enter", wait=1.5)
    return ["CHANGE:"]

"""How to reach the first form of each program, and how to save it. Found by hand, one program at a time."""
import struct, time
from old import Old

PROGRAMS = {
    "sccv": dict(folder="/p/sccv-untrusted", start=["set CLIPPER=F40", "SCCV.EXE"], letters=860, conf={"keyboard_layout": "po 860"}, file="CVBCLIEN.DBF"),
    "alankar": dict(folder="/w/alankar", start=["set CLIPPER=F40", "ALANKAR.EXE"], letters=437, conf={}, file="ADDRESS.TRP"),
    "camera3": dict(folder="/p/untrusted-camera3/BIN", start=["set CLIPPER=F40", "CAM3.EXE"], letters=860, conf={"keyboard_layout": "po 860"}, file="SOCIOS.DBF"),
}
# row, column, length, column in the file. Alankar's client code and department come before these: open_form fills them.
BOXES = {
    "sccv": {"name": (9, 22, 35, "NOMCLI"), "address": (10, 22, 45, "ENDCLI"), "city": (11, 22, 20, "CIDCLI"), "postcode": (12, 22, 9, "CEPCLI"),
             "state": (13, 22, 2, "UFCLI"), "phone": (14, 22, 14, "TELCLI"), "rg": (15, 22, 13, "RGCLI"), "cic": (16, 22, 15, "CICCLI"),
             "birthday": (17, 22, 8, "NASCLI"), "today": (13, 56, 8, "DATCLI"), "group": (16, 64, 1, "CONSOR")},
    "alankar": {"name": (8, 14, 40, "NAME"), "address": (9, 14, 35, "ADDRESS1"), "address2": (10, 14, 30, "ADDRESS2"),
                "address3": (11, 14, 25, "ADDRESS3"), "place": (11, 54, 20, "PLACE"), "city": (12, 14, 15, "CITY"), "pincode": (12, 54, 6, "PINCODE"),
                "phone": (14, 14, 25, "PHONE"), "fax": (14, 49, 25, "FAX"), "desc": (16, 34, 10, "DESC")},
    "camera3": {"name": (7, 12, 33, "NOME_SOCIO"), "number": (7, 55, 5, "NUME_SOCIO"), "address": (9, 12, 33, "ENDE_SOCIO"), "district": (9, 55, 21, "BAIR_SOCIO"),
                "city": (11, 12, 21, "CIDA_SOCIO"), "state": (11, 43, 2, "ESTA_SOCIO"), "postcode": (11, 55, 6, "CEP__SOCIO"), "phone": (11, 68, 8, "FONE_SOCIO"),
                "cpf": (13, 12, 14, "CPF__SOCIO"), "id": (13, 40, 14, "IDEN_SOCIO"), "birthday": (13, 68, 8, "ANIV_SOCIO"), "dep1": (17, 4, 30, "DEP1_SOCIO"),
                "dep2": (17, 46, 30, "DEP2_SOCIO"), "dep3": (20, 4, 30, "DEP3_SOCIO"), "dep4": (20, 46, 30, "DEP4_SOCIO")},
}
FREE = {"sccv": "address", "alankar": "address", "camera3": "address"}  # the long box that takes the most kinds of letters


def at(program, box):
    return BOXES[program][box][:3]


def start(program, **conf):
    p = PROGRAMS[program]
    return Old(p["folder"], p["start"], p["letters"], {**p["conf"], **conf})


def open_form(p, program, code="902"):
    """From a fresh start to the empty form with the cursor in the first box."""
    if program == "sccv":
        assert p.wait_for("Clientes"), "no menu"
        p.press("Enter", wait=0.3)
        p.fill((8, 22, 5), code)
        assert p.wait_for("Codigo novo"), "the code is already taken"
        p.type("S")
        assert p.cursor_in(at(program, "name")), "no form"
    elif program == "alankar":
        assert p.wait_for("ADDRESS BOOK"), "no menu"
        p.press("Down", "Down", "Down", "Down", "Down", "Enter")
        while not p.wait_for("INS-insert", 0.3):  # it makes its own empty tables the first time and says so, twice
            assert p.wait_for("not found", 3), "no address book"
            p.press("Enter", wait=0.4)
        p.press("Insert", wait=0.3)
        p.fill((6, 18, 10), "MISC")
        p.fill((6, 53, 15), "")
        assert p.cursor_in(at(program, "name")), "no form"
    elif program == "camera3":
        if not p.wait_for("Cadastramento", 0.2):  # after a save it stands on this menu already
            assert p.wait_for("DIGITE A SENHA", 20), "no password question"
            assert p.cursor_in((22, 46, 6)), "no password box"
            p.type("MASTER")
            assert p.wait_for("MOVIMENTOS"), "no menu"
            p.press("Right", wait=0.3)
            assert p.wait_for("Cadastramento"), "no second menu"
        p.press("Enter")
        assert p.cursor_in(at(program, "name")), "no form"


def save(p, program):
    """From the last box, answer every question and go back to the menu."""
    if program == "sccv":
        assert p.wait_for("Os dados estao corretos"), "no save question"
        p.type("S")
        assert p.wait_for("Deseja continuar"), "no next question"
        p.type("N")
        time.sleep(0.4)
    elif program == "alankar":
        assert p.wait_for("[Save]"), "no save question"
        p.press("Right", "Enter", wait=0.3)
        p.press("Esc", wait=0.5)
    elif program == "camera3":
        assert p.wait_for("Confirmar"), "no save question"
        p.press("Enter", wait=0.4)
        assert p.wait_for("MAIS UM SOCIO"), "no next question"
        p.press("Right", "Enter", wait=0.4)


def rows(p, program, name=None):
    """Every row of the program's own table, read straight from the file: (deleted?, {column: bytes})."""
    b = open(f"{p.work}/{name or PROGRAMS[program]['file']}", "rb").read()
    count, head, size = struct.unpack("<IHH", b[4:12])
    cols, o = [], 32
    while b[o] != 13:
        cols.append((b[o : o + 11].split(b"\0")[0].decode(), b[o + 16]))
        o += 32
    out = []
    for i in range(count):
        r, q, one = b[head + i * size : head + (i + 1) * size], 1, {}
        for name_, n in cols:
            one[name_] = r[q : q + n]
            q += n
        out.append((r[:1] == b"*", one))
    return out

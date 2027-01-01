"""The main form of each program, corrected by hand. write_forms.py turns this into form.json, map.json and manifest.json.

Every position, column and key here was tried on the real program by run_map.py. Six things need a rule:

maskedCells  Cells that change by themselves (a clock, a date the program fills in, a list behind the form). When the
             cursor stops inside one of them while boxes are still open, it is a box we do not fill: press Enter, type nothing.
afterSaveAnswers  A question the program asks, during the boxes or after the save. Each is answered when its words show.
openRow.keys Keys from the main menu. With by "key", the row's key is typed when the cursor stands in the key's own box.
picked       The key of a new record is not asked from anybody: the driver takes the highest number plus 1.
fixed        What every new record gets in a box that nobody is asked for.
number       A box may show a big number in groups, like 1.234,56. The group marks are taken off before the box is compared, but only
             when each stands in its own place. What is typed has none: 1234,56.
"""
EVIDENCE = "docs/spikes/2a.md"
DAY = {"order": "dmy", "yearDigits": 2, "century": {"from": 1900, "evidenceId": EVIDENCE}, "calendar": "gregory"}


def key(name, wait=None):
    return {"press": {"key": name}, **({"waitFor": wait} if wait else {})}


def text(words, wait=None):
    return {"press": {"text": words}, **({"waitFor": wait} if wait else {})}


def box(key, label, old, at, column, size=None, need=False, kind="text", hint=None, letters="as_typed", back="trimmed", **more):
    rule = {"key": key, "screen": "main", "at": list(at), "column": column, "required": need, "maxBytes": size or at[2], "letters": letters, "readBack": back, **more}
    return {"key": key, "label": label, "oldLabel": old, **({"hint": hint} if hint else {}), "kind": kind, "box": rule, "hiddenFor": []}


def big(*args, **more):
    """A box where the program makes capitals of a to z. It leaves accents alone, so our form makes the whole value capital first (docs/spikes/eac.md)."""
    return box(*args, letters="capitals", **more)


def side(file, kind, note, column=None):
    return {"file": file, "kind": kind, **({"column": column} if column else {}), "note": note}


FIVE_DOWN = [key("Down", "ADDRESS BOOK"), *[key("Down")] * 4]
WHOLE = {"decimal": ".", "places": 0, "stored": "dbf-N"}
COMMA = {"decimal": ",", "places": 2, "stored": "dbf-N"}
DAY4 = {"order": "dmy", "yearDigits": 4, "century": None, "calendar": "gregory"}
FORMS = {
    "sccv": {
        "id": "customer", "name": "New customer", "language": "pt", "letters": 860, "keyboard": "po 860", "file": "CVBCLIEN.DBF", "keyColumn": "CODCLI", "picked": True, "fixed": {"group": "N"},
        "fields": [
            big("code", "Customer number", "Codigo", (8, 22, 5), "CODCLI", need=True, kind="number", number=WHOLE, hint="A free number"),
            big("name", "Name", "Nome", (9, 22, 35), "NOMCLI", need=True),
            big("address", "Address", "Endereco", (10, 22, 45), "ENDCLI"),
            big("city", "City", "Cidade", (11, 22, 20), "CIDCLI"),
            big("postcode", "Postcode", "CEP", (12, 22, 9), "CEPCLI", size=8, need=True, kind="number", number=WHOLE, mask="99999-999", back="masked", hint="8 digits. This program cannot keep one that starts with 0"),
            big("state", "State", "U.F", (13, 22, 2), "UFCLI", need=True, hint="Two letters, like SP"),
            big("phone", "Phone", "Telefone", (14, 22, 14), "TELCLI", size=11, mask="(9999)999-9999", back="masked", hint="4 digits of the area, then 7"),
            big("rg", "Identity card", "R.G", (15, 22, 13), "RGCLI", size=10, mask="999.999.999-9", back="masked"),
            big("cic", "Tax number", "CIC", (16, 22, 15), "CICCLI", size=14, mask="99999999999-999", back="masked"),
            big("birthday", "Birthday", "Nascimento", (17, 22, 8), "NASCLI", kind="date", date=DAY, hint="1900 to 1999. This program has two digits for the year"),
            big("group", "Buying group", "Participa de Consorcio", (16, 64, 1), "CONSOR", need=True, kind="choice", choices=["S", "N"], hint="S is yes, N is no"),
        ],
        "startKeys": [], "pathKeys": [key("Enter", "Clientes")],
        "endKeys": [text("S", "Os dados estao corretos")], "leaveKeys": [],
        "answers": [("Codigo novo! Deseja cadastrar", [{"text": "S"}]), ("Deseja continuar", [{"text": "N"}])],
        "lines": {"Os dados estao corretos": (23, 14, 66, "Os dados estao corretos (S/N)?"), "Codigo novo! Deseja cadastrar": (23, 14, 66, "Codigo novo! Deseja cadastrar (S/N)?"), "Deseja continuar": (23, 14, 66, "Deseja continuar (S/N)?")},
        "title": (6, "Manutencao    de    Clientes"), "masked": [[13, 56, 8]],
        "openRow": {"by": "key", "keys": [key("Enter", "Clientes")]},
        "side": [side("CVBCLIEN.DBF", "header", "the date of the last change and the number of rows"), side("CVBCLIEN.DBF", "date", "the program fills in today itself, with the right century. Never type it: a typed 27 becomes 1927", "DATCLI"),
                 side("CVICLI1.NTX", "index", "its own list of customer numbers")],
        "danger": [("Exclui", {"text": "E"})],
    },
    "alankar": {
        "id": "address", "name": "New address", "language": "en", "letters": 437, "keyboard": "us 437", "file": "ADDRESS.TRP", "keyColumn": "NAME",
        "fields": [
            box("client", "Client code", "Client Code", (6, 18, 10), "CLIENTID", need=True, kind="choice", choices=["MISC"], hint="MISC: a person who is not in the customer list"),
            big("department", "Department", "Department", (6, 53, 15), "DEPT"),
            big("name", "Name", "Name", (8, 14, 40), "NAME", need=True),
            box("address", "Address", "Address", (9, 14, 35), "ADDRESS1"),
            box("address2", "Address, line 2", "", (10, 14, 30), "ADDRESS2"),
            box("address3", "Address, line 3", "", (11, 14, 25), "ADDRESS3"),
            big("place", "Part of town", "Place", (11, 54, 20), "PLACE"),
            big("city", "City", "City", (12, 14, 15), "CITY"),
            box("pincode", "Pincode", "Pincode", (12, 54, 6), "PINCODE", need=True, kind="number", number=WHOLE, hint="6 digits"),
            box("phone", "Phone", "Phone", (14, 14, 25), "PHONE"),
            box("fax", "Fax", "Fax", (14, 49, 25), "FAX"),
            big("about", "What is this address", "Description for this address", (16, 34, 10), "DESC", hint="Like HOME or OFFICE"),
        ],
        # Its menu goes back to the first line after every visit, so the five Downs belong to the path, not to the start.
        "startKeys": [], "pathKeys": [*FIVE_DOWN, key("Enter"), key("Insert", "INS-insert")],
        "endKeys": [key("Right", "[Save]"), key("Enter")], "leaveKeys": [key("Esc", "INS-insert")],
        "answers": [("is not found", [{"key": "Enter"}])],
        "lines": {"[Save]": (14, 22, 39, "[Change it] [Save] [Cancel]")},
        "title": (1, "INSERT MODE"), "masked": [],
        "openRow": {"by": "key", "keys": [*FIVE_DOWN, key("Enter"), key("F7", "F7-select"), text("MISC", "SELECT MODE"), key("Enter")]},
        "side": [side("ADDRESS.TRP", "header", "the date of the last change and the number of rows"), side("ADDRESS.TRP", "counter", "the program writes F: not marked for printing", "TAGGED"),
                 side("ADDRESS.CDX", "index", "its own sorted lists")],
        "danger": [("DEL-delete", {"key": "Delete"})],
    },
    "camera3": {
        "id": "member", "name": "New member", "language": "pt", "letters": 860, "keyboard": "po 860", "file": "SOCIOS.DBF", "keyColumn": "NUME_SOCIO",
        "fields": [
            big("name", "Name", "NOME", (7, 12, 33), "NOME_SOCIO", need=True),
            box("address", "Address", "ENDER.", (9, 12, 33), "ENDE_SOCIO"),
            box("district", "Part of town", "BAIRRO", (9, 55, 21), "BAIR_SOCIO"),
            big("city", "City", "CIDADE", (11, 12, 21), "CIDA_SOCIO"),
            big("state", "State", "ESTADO", (11, 43, 2), "ESTA_SOCIO", hint="Two letters, like SP"),
            box("postcode", "Postcode", "C.E.P.", (11, 55, 6), "CEP__SOCIO", size=5, mask="99.999", back="masked"),
            box("phone", "Phone", "FONE", (11, 68, 8), "FONE_SOCIO", size=7, mask="999-9999", back="masked"),
            box("cpf", "Tax number", "C.P.F.", (13, 12, 14), "CPF__SOCIO", size=11, need=True, mask="999.999.999-99", back="masked", hint="The program checks the last two digits"),
            big("id", "Identity card", "IDENTIDADE", (13, 40, 14), "IDEN_SOCIO"),
            box("birthday", "Birthday", "DATA NASC.", (13, 68, 8), "ANIV_SOCIO", kind="date", date=DAY, hint="1900 to 1999. This program has two digits for the year"),
            big("person1", "May also rent, 1", "DEPENDENTE N\u00ba 1", (17, 4, 30), "DEP1_SOCIO"),
            big("person2", "May also rent, 2", "DEPENDENTE N\u00ba 2", (17, 46, 30), "DEP2_SOCIO"),
            big("person3", "May also rent, 3", "DEPENDENTE N\u00ba 3", (20, 4, 30), "DEP3_SOCIO"),
            big("person4", "May also rent, 4", "DEPENDENTE N\u00ba 4", (20, 46, 30), "DEP4_SOCIO"),
        ],
        # Its maker prints this password in the program's own README.
        "startKeys": [text("MASTER", "DIGITE A SENHA"), key("Right", "MOVIMENTOS")], "pathKeys": [key("Enter", "Cadastramento")],
        "endKeys": [key("Enter", "Confirmar")], "leaveKeys": [],
        "answers": [("MAIS UM SOCIO", [{"key": "Right"}, {"key": "Enter"}])],
        "lines": {"Confirmar": (23, 2, 77, "Escolha a Opção : Confirmar Modificar Abandonar"), "MAIS UM SOCIO": (23, 13, 66, "DESEJA CADASTRAR MAIS UM SOCIO ? Sim ou Não")},
        "title": (5, "FICHA DE CADASTRO DE SOCIOS"), "masked": [[0, 66, 14], [7, 55, 5]],
        "openRow": {"by": "last", "keys": [key("Down", "Cadastramento"), key("Down"), key("Enter"), key("Enter", "Consulta por N"), text("F", "FINAL"), key("Enter")]},
        "side": [side("SOCIOS.DBF", "header", "the date of the last change and the number of rows"), side("SOCIOS.DBF", "counter", "0 on a new member: films out now", "NUME_FITAS"),
                 side("SOCIOS.DBF", "counter", "0 on a new member: credit card", "FICHA_CRED"), side("SOCIOS01.CDX", "index", "its own list by name"),
                 side("SOCIOS02.CDX", "index", "its own list by number")],
        "danger": [("Exclus\u00f5es", {"text": "E"})],
    },
    "dhpos": {
        "id": "stock-item", "name": "New stock item", "language": "en", "letters": 437, "keyboard": "us 437", "file": "KEYSHOP.TBL", "keyColumn": "STOCK",
        "fields": [
            box("stock", "Stock number", "STOCK NUMBER", (4, 0, 14), "STOCK", need=True, hint="The number on the thing, up to 14 digits"),
            box("description", "What is it", "DESCRIPTION", (4, 15, 24), "DESC", need=True),
            box("tax", "Tax", "TAX", (4, 40, 3), "TAX", size=1, need=True, kind="choice", choices=["0", "1", "2", "3", "4"], hint="0 is no tax"),
            box("price", "Price", "R PRICE", (4, 44, 7), "PRICE", need=True, kind="number", number={"decimal": ".", "places": 2, "stored": "digits"}),
            box("sale", "Sale price", "S PRICE", (4, 52, 7), "SALE", need=True, kind="number", number={"decimal": ".", "places": 2, "stored": "i32-le"}, hint="0.00 when there is no sale"),
        ],
        "startKeys": [key("Enter", "Press any key"), key("Enter", "Enter opening cash fund")],
        "pathKeys": [text("3", "File Maintenance"), key("Enter"), text("2", "Vendor list"), key("Enter"), key("End", "STOCK NUMBER"), key("Down")],
        "endKeys": [key("Esc", "STOCK NUMBER")], "leaveKeys": [],
        "answers": [("APRINT6.EXE is running", [{"key": "Enter"}])],
        "lines": {"APRINT6.EXE is running": (12, 19, 56, "1. APRINT6.EXE is running, continue.")},
        "title": (1, "STOCK NUMBER"), "masked": [[0, 0, 80], *[[r, 0, 80] for r in range(3, 18)], *[[r, 0, 80] for r in range(19, 23)]],
        "openRow": {"by": "last", "keys": [text("3", "File Maintenance"), key("Enter"), text("2", "Vendor list"), key("Enter"), key("End", "STOCK NUMBER"), key("Up")]},
        "side": [*[side("KEYSHOP.TBL", "counter", "0 on a new line. This form never changes it", c) for c in ("CATEGORY", "SOLD", "VALUE", "ONHAND", "COST", "MODEL", "PACK")],
                 side("KEYSHOP.IDX", "index", "one byte for each line: the stock number modulo 256"), side("KEYSHOP.POS", "counter", "the register's own totals and time"),
                 side("NULL1", "counter", "the totals of the day, printed anew with each start"), side("NULL2", "counter", "the same page once more"),
                 side("POLE.DAT", "counter", "the words for the price sign on the counter"), side("WLSDFKJN.DRY", "counter", "the last thing it printed")],
        "danger": [("Set Date/Time", {"text": "6"}), ("Read inventory", {"text": "9"}), ("Move/Export lines", {"key": "F5"})],
    },
    "fluxo": {
        "id": "account", "name": "New account", "language": "pt", "letters": 850, "keyboard": "br 850", "file": "BANCO.DBF", "keyColumn": "NCONTA", "evidence": "docs/spikes/w5.md",
        "fields": [
            big("number", "Account number", "N\u00famero da Conta", (9, 35, 10), "NCONTA", need=True, kind="number", number=WHOLE, hint="A free number, up to 10 digits"),
            big("account", "Account or bank", "Conta / Banco", (10, 35, 30), "BANCO", need=True),
            big("agency", "Branch number", "Ag\u00eancia", (11, 35, 5), "AGENC", need=True, kind="number", number=WHOLE, hint="Up to 5 digits. 0 when there is none"),
            big("opening", "Opening balance", "Saldo Inicial", (12, 35, 14), "SALINI", size=12, need=True, kind="number", number=COMMA, hint="With a comma, like 1234,56"),
            big("now", "Balance now", "Saldo Atual", (13, 35, 14), "SALATU", size=12, need=True, kind="number", number=COMMA, hint="With a comma, like 1234,56"),
            big("since", "Date", "Data", (14, 35, 10), "DTA", need=True, kind="date", date=DAY4, hint="Day, month, and four digits for the year"),
        ],
        "startKeys": [key("Enter", "Tecle <Enter>")], "pathKeys": [key("Enter", "Cadastro"), key("Enter", "Fornecedores")],
        "endKeys": [key("Enter", "Confirma Inclus\u00e3o")], "leaveKeys": [key("Esc", "Cadastro de Contas"), key("Esc", "Fornecedores")],
        "answers": [],
        "lines": {"Confirma Inclusão": (22, 2, 77, "Confirma Inclusão ? SimNao")},
        "title": (2, "Cadastro de Contas"), "masked": [[0, 1, 10]],
        "openRow": {"by": "key", "keys": [key("Enter", "Cadastro"), key("Enter", "Fornecedores")]},
        "side": [side("BANCO.DBF", "header", "the date of the last change and the number of rows"), side("BANNRO.NTX", "index", "its own list by number"),
                 side("BANCONT.NTX", "index", "its own list by name")],
        "danger": [("F6-Exclui", {"key": "F6"})],
    },
}

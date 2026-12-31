"""The one form this test uses: a customer in SCCV, a Brazilian car dealer program of 1994.

The program asks for the customer code itself, so the runner takes the next free one.
That matters here: SCCV refuses a code it already has, and a code in the request would
let the old program hide a sale typed twice. The record is known by its name.
"""
import re, time
from old import Old, WrongMode

FILE, KEY = "CVBCLIEN.DBF", "CODCLI"
CODE_AT = (8, 22, 5)
# key, column in the file, box on the screen (row, column, length), how it is shown
BOXES = [
    ("name", "NOMCLI", (9, 22, 35), "text"),
    ("address", "ENDCLI", (10, 22, 45), "text"),
    ("city", "CIDCLI", (11, 22, 20), "text"),
    ("postcode", "CEPCLI", (12, 22, 9), "postcode"),
    ("state", "UFCLI", (13, 22, 2), "text"),
    ("phone", "TELCLI", (14, 22, 14), "mask"),
    ("rg", "RGCLI", (15, 22, 13), "mask"),
    ("cic", "CICCLI", (16, 22, 15), "mask"),
    ("birthday", "NASCLI", (17, 22, 8), "date"),
    ("since", "DATCLI", (13, 56, 8), "date"),
    ("plan", "CONSOR", (16, 64, 1), "text"),
]


def typed(kind, value):
    """The keys for a value. The old form puts the marks of a mask in by itself."""
    if kind == "date":
        return value[6:8] + value[4:6] + value[2:4]
    return re.sub(r"\D", "", value) if kind in ("mask", "postcode") else value


def from_screen(kind, shown):
    """What the screen shows, as the file must hold it. Every year in this test is a 19.. year."""
    if kind == "date":
        d, m, y = shown.split("/")
        return f"19{y}{m}{d}"
    return shown.replace("-", "").strip() if kind == "postcode" else shown


class Sccv(Old):
    """The emulator with SCCV in it. `on_key(n)` is called after key n of the form went in, letters and Enter alike."""

    keys, on_key = None, None

    def push(self, codes):
        refused = super().push(codes)
        if self.keys is not None:
            self.keys += 1
            self.on_key(self.keys)
        return refused

    def need(self, words, limit=8.0):
        if not self.wait_for(words, limit):
            raise RuntimeError(f"the screen never showed {words!r}: " + " / ".join(x.strip() for x in self.text()[20:25]))

    def at_menu(self, limit=8.0):
        """The main menu with its first small menu open, and no form over it."""
        end = time.time() + limit
        while time.time() < end:
            try:
                lines = self.text()
            except WrongMode:  # the emulator is still starting
                lines = [""] * 25
            if lines[7].startswith(" \u2514" + "\u2500" * 12 + "\u2518") and "Calculadora" in lines[22] and self.cursor() == (4, 2):
                return
            time.sleep(0.01)
        raise RuntimeError("the main menu did not come: " + " / ".join(x.strip() for x in self.text()[6:9]))

    def open_code(self, code):
        """From the main menu to the customer form, with the code typed."""
        self.press("Enter", wait=0)
        if not self.cursor_in(CODE_AT):
            raise RuntimeError(f"the code box did not open, cursor {self.cursor()}")
        self.fill(CODE_AT, str(code))

    def type_form(self, code, values, on_key):
        self.open_code(code)
        self.need("Codigo novo")
        self.type("S", wait=0)
        self.keys, self.on_key = 0, on_key
        for key, _, at, kind in BOXES:
            self.fill(at, typed(kind, values[key]))
        count, self.keys = self.keys, None
        self.need("corretos")
        return count

    def read_form(self):
        return {key: from_screen(kind, self.box(at)) for key, _, at, kind in BOXES}

    def save_key(self):
        self.type("S", wait=0)

    def leave(self):
        self.need("Deseja continuar")
        self.type("N", wait=0)
        self.at_menu()

    def reopen(self, code, on_half_way):
        """Open the record again by its code, read it, and go back to the menu. Changes nothing."""
        self.open_code(code)
        on_half_way()
        self.need("ja cadastrado")
        seen = {"code": self.box(CODE_AT).strip(), **self.read_form()}
        self.type("R", wait=0)
        if not self.cursor_in(CODE_AT):
            raise RuntimeError("the form did not come back after the look")
        self.press("Esc", wait=0)
        self.at_menu()
        return seen

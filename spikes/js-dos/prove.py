"""Step 1 of the practice copy: what can a page do with SCCV inside js-dos 8.5.4? Prints what it saw.

prove.py <folder with wdosbox.js and wdosbox.wasm of js-dos 8.5.4> <clean SCCV book> [chromium|firefox|webkit]
Needs `pip install playwright`. Nothing is sent anywhere: the page, js-dos and the book come from this script's own small server.
"""
import base64, functools, hashlib, http.server, os, sys, threading, time
from playwright.sync_api import sync_playwright

ENGINE, BOOK, KIND = sys.argv[1], sys.argv[2], (sys.argv[3:] or ["chromium"])[0]
HERE = os.path.dirname(os.path.abspath(__file__))
CP860 = "".join(bytes([i]).decode("cp860") for i in range(256))
CONF = """[dosbox]
machine=svga_s3
memsize=16
[cpu]
cycles=fixed 20000
[mixer]
nosound=true
[sblaster]
sbtype=none
[autoexec]
@echo off
mount c book
c:
config -securemode
date {today}
mount d .
set CLIPPER=F40
SCCV.EXE
"""


class Files(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        name = os.path.basename(self.path)
        path = f"{ENGINE if name.startswith('wdosbox') else HERE}/{name}"
        if not os.path.isfile(path):
            return self.send_error(404)
        body = open(path, "rb").read()
        self.send_response(200)
        self.send_header("Content-Type", {"js": "text/javascript", "wasm": "application/wasm"}.get(name.rsplit(".")[-1], "text/html"))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


class Pc:
    def __init__(self, browser, files):
        self.page = browser.new_page()
        self.page.goto(f"http://127.0.0.1:{web.server_port}/probe.html")
        self.page.evaluate("f => { window.files = f.map(([n, b]) => [n, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))]); }",
                           [[n, base64.b64encode(b).decode()] for n, b in files.items()])
        t = time.time()
        self.page.evaluate("c => ask('start', { url: 'wdosbox.js', conf: c, files })", CONF.replace("{today}", time.strftime("%m-%d-%Y")))
        for _ in range(100):
            found = self.ask("locate")
            if len(found["bios"]) == len(found["cells"]) == 1 and self.shows("Clientes"):
                break
            time.sleep(0.05)
        else:
            raise SystemExit(f"no menu: {found} {self.ask('log')[-5:]}")
        self.start_seconds, self.found = time.time() - t, found

    def ask(self, op, arg=None):
        return self.page.evaluate("([o, a]) => ask(o, a).then((r) => (r instanceof Uint8Array ? Array.from(r) : r))", [op, arg])

    def lines(self):
        cells = self.ask("cells")[::2]
        return ["".join(CP860[b] if b >= 32 else " " for b in cells[i : i + 80]).rstrip() for i in range(0, 2000, 80)]

    def shows(self, words):
        return any(words in line for line in self.lines())

    def until(self, test, what, seconds=6):
        end = time.time() + seconds
        while not test():
            if time.time() > end:
                raise SystemExit(f"waited for {what}\n" + "\n".join(self.lines()))
            time.sleep(0.01)

    def key(self, scan, letter):
        self.until(lambda: (b := self.ask("bios"))["head"] == b["tail"], "an empty key ring")
        self.ask("push", {"scan": scan, "letter": letter})

    def enter(self):
        self.key(0x1C, 13)

    def fill(self, row, col, size, text):
        inside = lambda: (c := self.ask("bios")["cursor"])[0] == row and col <= c[1] < col + size
        self.until(inside, f"the box at {row},{col}")
        for ch in text:
            before = self.ask("bios")["cursor"]
            self.key(0, CP860.index(ch))
            self.until(lambda: self.ask("bios")["cursor"] != before, f"the cursor to move after {ch!r}")
        time.sleep(0.1)
        if inside():
            self.enter()

    def files(self):
        return {n: base64.b64decode(b) for n, b in self.page.evaluate("ask('files').then((f) => f.map(([n, b]) => [n, btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''))]))")}


def rows(dbf):
    n, head, size = int.from_bytes(dbf[4:8], "little"), int.from_bytes(dbf[8:10], "little"), int.from_bytes(dbf[10:12], "little")
    return [dbf[head + i * size : head + (i + 1) * size].decode("cp860") for i in range(n)]


BOXES = [((9, 22, 35), "SAMPLE, JOÃO ÇÉÍÕÚ"), ((10, 22, 45), "8 RUA DA AMOSTRA"), ((11, 22, 20), "SÃO PAULO"), ((12, 22, 9), "13010000"), ((13, 22, 2), "SP"),
         ((14, 22, 14), "00195550101"), ((15, 22, 13), "1112223334"), ((16, 22, 15), "11122233344000"), ((17, 22, 8), "140361"), ((13, 56, 8), ""), ((16, 64, 1), "N")]

web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Files)
threading.Thread(target=web.serve_forever, daemon=True).start()
book = {n: open(f"{BOOK}/{n}", "rb").read() for n in sorted(os.listdir(BOOK))}
with sync_playwright() as p:
    browser = getattr(p, KIND).launch()
    print(KIND, browser.version)
    pc = Pc(browser, book)
    print("the lock:", [line.split(" ", 1)[1].strip() for line in pc.ask("log") if "secure mode" in line and "stdout" in line])
    print(f"start to the menu {pc.start_seconds:.2f} s; found once each: {pc.found}")
    print("bytes that differ from the documented copy, screen and first 640 KB:", pc.ask("agree"))
    t = time.time()
    pc.enter()
    pc.fill(8, 22, 5, "23")
    pc.until(lambda: pc.shows("Codigo novo"), "the question about a new code")
    pc.key(0, ord("S"))
    for at, text in BOXES:
        pc.fill(*at, text)
    pc.until(lambda: pc.shows("Os dados estao corretos"), "the save question")
    print("\n".join(line for line in pc.lines() if line.strip("▓░ │║")))
    print("bytes that differ now:", pc.ask("agree"), " colours in use:", sorted(set(pc.ask("cells")[1::2])))
    pc.key(0, ord("S"))
    pc.until(lambda: pc.shows("Deseja continuar"), "the next question")
    before_leaving = pc.files()
    pc.key(0, ord("N"))
    pc.until(lambda: pc.shows("Relatório"), "the menu again")
    left = pc.files()
    print(f"typed and saved in {time.time() - t:.1f} s")
    time.sleep(1)
    later = pc.files()
    pc.key(0x2D, 0)  # Alt+X, the program's own way out
    pc.until(lambda: pc.shows("Deseja Realmente Sair"), "the question about leaving")
    pc.key(0, ord("S"))
    pc.until(lambda: any(line.endswith("C:\\>") for line in pc.lines()), "DOS")
    print("after Alt+X and S:", [line for line in pc.lines() if line][-1:])
    quit_ = pc.files()
    changed = lambda a, b: sorted(n for n in {*a, *b} if a.get(n) != b.get(n))
    print("changed against the first book:", changed(book, left))
    print("form still open against form left:", changed(before_leaving, left))
    print("form left, against one second later:", changed(left, later), " against program quit:", changed(left, quit_))
    print("rows", len(rows(book["CVBCLIEN.DBF"])), "to", len(rows(left["CVBCLIEN.DBF"])), repr(rows(left["CVBCLIEN.DBF"])[-1]))
    print("old rows the same:", rows(book["CVBCLIEN.DBF"]) == rows(left["CVBCLIEN.DBF"])[:-1])
    pc.page.close()

    again = Pc(browser, left)  # put the book back into a new computer and open the record
    again.enter()
    again.fill(8, 22, 5, "23")
    again.until(lambda: again.shows("ja cadastrado"), "the old record")
    print("\n".join(again.lines()[8:18]))
    print("files after only reading:", changed(left, again.files()))
    browser.close()

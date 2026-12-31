"""Short test 2h, the helper by itself. Run in the container: test_2h.py <folder with PRNCATCH.COM and COPYPRN.COM>"""
import sys, tempfile, time

sys.path.insert(0, "/s/2h")
from old import Old
from paper import Paper

TOOLS = sys.argv[1]


def com(*parts):
    return bytes.fromhex("".join(parts).replace(" ", ""))


BIOS = com("BA0000 B80002 CD17 B80001 CD17 B441 B041 B400 CD17 C3")  # ask, start, print A
DOS5 = com("B405 B242 CD21 C3")  # DOS: print B
BIG = bytes(65 + i % 26 for i in range(15000))


def prompt(helper=TOOLS, **files):
    folder = tempfile.mkdtemp()
    for name, body in files.items():
        open(f"{folder}/{name}", "wb").write(body)
    p = Old(folder, ["cls"], work="/tmp/own", helper=helper)
    assert p.wait_for("C:\\>")
    time.sleep(0.3)
    return p


def go(p, word, wait=0.6):
    p.type(word)
    p.press("Enter", wait=wait)


def said(p, letter):
    """COPYPRN shows one letter and leaves; the prompt may stand right behind it."""
    return any(x.strip() in (letter, letter + "C:\\>") for x in p.text())


def say(name, ok, note):
    print(f"{'PASS' if ok else 'FAIL'} {name}: {note}", flush=True)


files = {"B17.COM": BIOS, "D05.COM": DOS5, "IN.TXT": BIG, "COPYPRN.COM": open(f"{TOOLS}/COPYPRN.COM", "rb").read()}

p = prompt(helper=None, **files)
go(p, "copyprn")
quiet = said(p, "A")
try:
    go(p, "d05", 1)
    p.read(0x449, 1)
    alive = p.proc.poll() is None
except OSError:
    alive = False
end = open(p.log, errors="replace").read().strip().split("\n")[-1][:160]
say("without_the_helper_dos_call_05_stops_the_emulator", not alive, f"emulator alive after it: {alive}. Before it, a write to PRN was called fine by DOS: {quiet}. Last line of its log: {end!r}")
p.stop()

p = prompt(**files)
paper = Paper(p)
go(p, "b17")
a, asked = paper.take(), paper.counts()["asked"]
go(p, "d05")
b = paper.take()
say("bios_and_dos_letters_are_kept", (a, b, asked) == (b"A", b"B", 1), f"INT 17h {a!r}, asked {asked} time, INT 21h/05h {b!r}, emulator alive")
go(p, "copyprn")
c, d = paper.take(), paper.counts()
same_file = open("/tmp/own/OUT.TXT", "rb").read() == BIG
say("a_write_to_prn_is_kept_and_files_are_left_alone", c == BIG and same_file and d["closed"] == 1, f"{len(c)} of {len(BIG)} bytes the same: {c == BIG}. The file written next is right: {same_file}. PRN closed {d['closed']} time")
go(p, "copyprn")
c = paper.take()
say("the_ring_runs_over_its_edge", c == BIG, f"{len(c)} bytes, same: {c == BIG}")
for _ in range(4):
    go(p, "copyprn")
    paper.take()
c = paper.counts()
say("the_counts_run_over_65536", paper.got.endswith(BIG * 6) and c["total"] == c["taken"], f"{len(paper.got)} bytes in all, count now {c['total']}")
go(p, "copyprn")
go(p, "copyprn")
c, told = paper.counts(), said(p, "F")
left = paper.take()
say("a_full_ring_is_told_to_the_program", told and len(left) == 16384 and c["lost"] == 1, f"nobody emptied it: {len(left)} bytes kept, the program was told that not all went in: {told}, lost letters counted {c['lost']}")
go(p, "x:\\prncatch")
say("starting_it_twice_does_nothing", any("already" in x for x in p.text()), "second start says so and leaves")
p.stop()

"""The one test of docs/spikes/cjk.md. Run in the container: run.py <folder with VZ Editor> <case> [folder for a picture]

  type   open a Japanese file in VZ Editor, read a line, type a word, save, look at the file. Must say PASS
  plain  the same, with a file that has no end mark (1A), to show what the program adds
  quiet  the same without the typing. Must say FAIL
  off    the same with the Japanese mode of the emulator off. Must say FAIL
"""
import os, platform, shutil, sys, time

from machine import Machine

VZ, CASE = sys.argv[1], sys.argv[2]
PICTURES = sys.argv[3] if len(sys.argv) > 3 else None
FIRST, LINE, LAST, WORD = "一行目", "顧客名　十日町ソース店　ｶﾅ　電話 03", "三行目", "能登表具店"
END = b"" if CASE == "plain" else b"\x1a"
BEFORE = "\r\n".join([FIRST, LINE, LAST, ""]).encode("cp932") + END
WANT = "\r\n".join([FIRST + WORD, LINE, LAST, ""]).encode("cp932") + END
results = []


def say(number, ok, note):
    results.append(ok)
    print(f"{'yes' if ok else 'NO '} {number}: {note}", flush=True)


def rows(m):
    """VZ Editor draws its own small arrow (1B) where a line ends. It is on the screen, but it is not part of the line."""
    return [r.rstrip(" ").removesuffix("\x1b") for r in m.text()]


def picture(m, name):
    if PICTURES:
        m.picture(f"{PICTURES}/{name}.png")


shutil.rmtree("/tmp/in", ignore_errors=True)
os.mkdir("/tmp/in")
for name in ("VZIBMJ.COM", "VZIBMJ.DEF", "VZSEL.COM"):
    shutil.copyfile(f"{VZ}/{name}", f"/tmp/in/{name}")
with open("/tmp/in/KYAKU.TXT", "wb") as f:
    f.write(BEFORE)

m = Machine("/tmp/in", ["vzsel > sel.txt", "pause", "vzibmj kyaku.txt"], dosv="off" if CASE == "off" else "jp")
time.sleep(4)
with open("/tmp/c/SEL.TXT", "rb") as f:
    print(f"case {CASE}, {platform.machine()}. The program's own look at the machine: {f.read().decode('cp932').strip()}. Letters at %04X:%04X" % m.buffer())
early = LINE in rows(m)
m.key("Return", wait=3)           # leaves the pause, starts the program
m.key("Return", wait=3)           # the program asks for a file with its extra functions. Enter goes on without it
seen = rows(m)
picture(m, f"{CASE}-open")
say(1, LINE in seen, f"the line, read from memory: {next((r for r in seen if '店' in r), None)!r}")
say(2, not early and WORD not in "".join(seen), "before the file was opened the line was not there, and the word was not there")
m.key("Up", "Up", "Home", "End")
if CASE != "quiet":
    m.word(WORD)
keys = m.last_keys(10)
codes = [c for a, b in zip(*[iter(WORD.encode("cp932"))] * 2) for c in (0xF100 | a, 0xF000 | b)]
say(3, keys == codes, "the last ten key codes in the keyboard ring: " + " ".join(f"{k:04X}" for k in keys))
seen = rows(m)
picture(m, f"{CASE}-typed")
say(4, FIRST + WORD in seen, f"the word, read back from memory: {next((r for r in seen if r.startswith(FIRST)), None)!r}")
m.key("Escape", "s", wait=1)      # save, the program shows the name of the file
m.key("Return", wait=2)
with open("/tmp/c/KYAKU.TXT", "rb") as f:
    after = f.read()
say(5, after == WANT and after.count(WORD.encode("cp932")) == 1, f"{len(BEFORE)} bytes before, {len(after)} after, {len(WANT)} wanted")
if after != WANT:
    print("    wanted", WANT.hex(" "))
print("    file  ", after.hex(" "))
m.stop()
print("PASS" if all(results) else "FAIL", CASE, flush=True)
sys.exit(not all(results))

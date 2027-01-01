"""A small driver for a Japanese DOS program inside DOSBox-X. It runs in the container, next to the emulator.

DOSBox-X has no web address of its own, so this reads the memory of the old machine out of the emulator's own
process (/proc/<id>/mem, read only) and types on the window of a screen that nobody sees.
"""
import os, re, shutil, struct, subprocess, time

MEGABYTES = 16
# Asks DOS/V where it keeps the letters (INT 10h, AH=FEh, ES:DI = B800:0) and leaves the answer at 0:4F0.
ASK = bytes.fromhex("B800B8 8EC0 31FF B4FE CD10 31C0 8ED8 893EF004 8C06F204 B8004C CD21".replace(" ", ""))
CONF = """[sdl]
output=surface
[dosbox]
machine=svga_s3
memsize={mb}
quit warning=false
[dosv]
dosv={dosv}
getsysfont=false
[config]
country=81,932
[log]
logfile={log}
"""


class Machine:
    def __init__(self, folder, lines, dosv="jp", work="/tmp/c", show=":7"):
        self.work, self.show = work, show
        shutil.rmtree(work, ignore_errors=True)
        shutil.copytree(folder, work)
        subprocess.run(["chmod", "-R", "u+w", work], check=True)
        with open(f"{work}/ASK.COM", "wb") as f:
            f.write(ASK)
        with open("/tmp/x.conf", "w") as f:
            f.write(CONF.format(mb=MEGABYTES, dosv=dosv, log="/tmp/dosbox-x.log"))
        self.env = {**os.environ, "DISPLAY": show, "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8"}
        self.screen = subprocess.Popen(["Xvfb", show, "-screen", "0", "1024x768x24", "-nolisten", "tcp"], stderr=subprocess.DEVNULL)
        self._until(lambda: os.path.exists(f"/tmp/.X11-unix/X{show[1:]}"), 20, "the screen did not start")
        args = ["dosbox-x", "-conf", "/tmp/x.conf", "-fastlaunch", "-nopromptfolder"]
        for line in [f"mount c {work}", "c:", "config -securemode", "ask", *lines]:
            args += ["-c", line]
        self.out = open("/tmp/dosbox-x.out", "wb")
        self.proc = subprocess.Popen(args, env=self.env, stdout=self.out, stderr=subprocess.STDOUT)
        self.base = None
        self._until(self._find_memory, 60, "the memory of the old machine was not found")

    def _until(self, test, seconds, why):
        end = time.time() + seconds
        while time.time() < end:
            got = test()
            if got:
                return got
            time.sleep(0.2)
        raise SystemExit(why)

    def _find_memory(self):
        """The old machine's memory is one big block. The BIOS notes at its start tell which one it is."""
        if self.proc.poll() is not None:
            raise SystemExit("the emulator stopped: " + open("/tmp/dosbox-x.out", errors="replace").read()[-800:])
        found = []
        with open(f"/proc/{self.proc.pid}/maps") as maps, open(f"/proc/{self.proc.pid}/mem", "rb", 0) as mem:
            for line in maps:
                m = re.match(r"([0-9a-f]+)-([0-9a-f]+) rw", line)
                if not m:
                    continue
                start, end = int(m[1], 16), int(m[2], 16)
                if end - start < MEGABYTES << 20:
                    continue
                # a big block starts 16 bytes into a page, and the page can lie anywhere in this stretch
                for skip in range(16, end - start - (MEGABYTES << 20) + 4096, 4096):
                    try:
                        mem.seek(start + skip + 0x400)
                        notes = mem.read(0x100)
                    except OSError:
                        break
                    kb, cols = struct.unpack_from("<H", notes, 0x13)[0], struct.unpack_from("<H", notes, 0x4A)[0]
                    ports = struct.unpack_from("<H", notes, 0x63)[0]
                    if 600 <= kb <= 640 and cols == 80 and ports == 0x3D4:
                        found.append(start + skip)
        if len(found) == 1:
            self.base = found[0]
        return len(found) == 1

    def read(self, at, count):
        with open(f"/proc/{self.proc.pid}/mem", "rb", 0) as mem:
            mem.seek(self.base + at)
            return mem.read(count)

    def buffer(self):
        """Where DOS/V said its letters are, as segment and offset. B800 means that no DOS/V answered."""
        off, seg = struct.unpack("<HH", self.read(0x4F0, 4))
        return seg, off

    def cells(self):
        """The letters on the screen, one row of bytes each. None without DOS/V: DOSBox-X keeps the memory of the
        video card (B800) in another place, and this driver does not read that."""
        seg, off = self.buffer()
        if seg == 0xB800:
            return []
        rows = self.read(0x484, 1)[0] + 1
        raw = self.read(seg * 16 + off, 80 * rows * 2)
        return [raw[r * 160:(r + 1) * 160:2] for r in range(rows)]

    def text(self):
        return [r.replace(b"\0", b" ").decode("cp932", "replace") for r in self.cells()]

    def last_keys(self, count):
        """The newest key codes that went through the BIOS keyboard ring, oldest first."""
        tail = struct.unpack("<H", self.read(0x41C, 2))[0]
        ring = struct.unpack("<16H", self.read(0x41E, 32))
        at = (tail - 0x1E) // 2
        return [ring[(at - count + i) % 16] for i in range(count)]

    def cursor(self):
        col, row = self.read(0x450, 2)
        return row, col

    def wait_for(self, words, seconds=20):
        return self._until(lambda: any(words in line for line in self.text()), seconds, f"not on the screen: {words}\n" + "\n".join(self.text()))

    def _x(self, *args):
        subprocess.run(["xdotool", *args], env=self.env, check=True, capture_output=True)

    def key(self, *names, wait=0.4):
        for name in names:
            self._x("key", "--delay", "60", name)
            time.sleep(wait)

    def word(self, text, wait=0.8):
        """Each letter arrives as text from the keyboard side, the way a Japanese input program hands it over."""
        for letter in text:
            self._x("type", "--delay", "150", letter)
            time.sleep(0.25)
        time.sleep(wait)

    def picture(self, path):
        subprocess.run(["import", "-window", "root", path], env=self.env, check=True, capture_output=True)

    def stop(self):
        for p in (self.proc, self.screen):
            p.terminate()
            try:
                p.wait(5)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()
        self.out.close()

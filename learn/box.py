"""The outside of one container: start it, tell the hands what to do, stop it. Runs on this computer.

No network, no rights, the program folder read-only, a limit on memory, processes and time.

The old program is a stranger's code. So there are two folders: `shared` is mounted, and the container may write there.
`out` is not mounted: every log and every copy that we read later stands there, and only this computer writes to it.
"""
import json, os, pathlib, re, shutil, subprocess, tempfile, threading, uuid

from fetch import fetch

REPO = pathlib.Path(__file__).resolve().parent.parent
IMAGE = os.environ.get("IMAGE", "1994-emulator:test")
LIMIT = 420  # seconds one container may live
ANSWER = 8 << 20  # the longest answer we read, in letters
LOG = 1 << 20  # the longest log we keep, in bytes


class Gone(Exception):
    """The emulator or its container stopped answering."""


class Hands:
    def __init__(self, folder, out):
        out.mkdir(parents=True, mode=0o700)
        self.out, self.shared = out, pathlib.Path(tempfile.mkdtemp(prefix="shared-", dir=out.parent))  # mkdtemp makes it 0700
        self.name = f"learn-{os.getpid()}-{uuid.uuid4().hex[:8]}"
        self.p = subprocess.Popen(
            ["docker", "run", "--rm", "-i", "--init", "--platform", "linux/amd64", "--network", "none", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
             "-m", "768m", "--pids-limit", "200", "--log-driver", "none", "--user", f"{os.getuid()}:{os.getgid()}", "-w", "/tmp", "-e", "HOME=/tmp",
             "--name", self.name, "-e", "TZ=EST5", "-e", "PYTHONDONTWRITEBYTECODE=1",
             "-v", f"{REPO / 'learn/hands.py'}:/h/hands.py:ro", "-v", f"{REPO / 'spikes/2a/old.py'}:/s/2a/old.py:ro",
             "-v", f"{folder}:/prog:ro", "-v", f"{self.shared}:/out", IMAGE, "timeout", "-k", "3", str(LIMIT), "python3", "/h/hands.py"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace")
        self.log = threading.Thread(target=self._log, daemon=True)
        self.log.start()

    def _log(self):
        """What the container says goes to our own folder, and only the first part of it."""
        left = LOG
        with open(self.out / "container.log", "w", encoding="utf8") as log:
            while part := self.p.stderr.read(4096):
                log.write(part[:left])
                left = max(0, left - len(part))

    def __call__(self, do, **more):
        try:
            self.p.stdin.write(json.dumps({"do": do, **more}) + "\n")
            self.p.stdin.flush()
            line = self.p.stdout.readline(ANSWER)
        except (BrokenPipeError, ValueError) as e:
            raise Gone(str(e)) from None
        if not line.endswith("\n"):
            raise Gone("the container ended" if not line else "an answer without end")
        got = json.loads(line)
        if "error" in got:
            # A stranger's code runs in there, so its words stay in our own folder. Only the kind of the error goes on.
            (self.out / "error.txt").write_text(str(got["error"])[:2000], "utf8")
            kind = re.match(r"[A-Za-z]{1,40}(?=:)", str(got["error"]))
            raise Gone(f"an error inside: {kind[0] if kind else 'unknown'}")
        return got

    def keep(self, name):
        """The files of this copy, taken out with care into our own folder."""
        if not re.fullmatch(r"[a-z0-9-]+", name):
            raise ValueError("a name of small letters and digits")
        got = self("keep", name=name)
        fetch(self.shared, name, self.out / name)
        return got

    def close(self):
        try:
            self.p.stdin.close()
            self.p.wait(15)
        except (OSError, subprocess.TimeoutExpired):
            subprocess.run(["docker", "rm", "-f", self.name], capture_output=True)  # only the one this object started
            self.p.wait(15)
        self.log.join(5)
        shutil.rmtree(self.shared)  # does not follow links

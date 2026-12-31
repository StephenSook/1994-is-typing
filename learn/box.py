"""The outside of one container: start it, tell the hands what to do, stop it. Runs on this computer.

No network, no rights, the program folder read-only, a limit on memory, processes and time.
"""
import json, os, pathlib, subprocess, uuid

REPO = pathlib.Path(__file__).resolve().parent.parent
IMAGE = os.environ.get("IMAGE", "1994-emulator:test")
LIMIT = 420  # seconds one container may live


class Gone(Exception):
    """The emulator or its container stopped answering."""


class Hands:
    def __init__(self, folder, out):
        out.mkdir(parents=True)
        out.chmod(0o777)
        self.name = f"learn-{os.getpid()}-{uuid.uuid4().hex[:8]}"
        self.log = open(out / "container.log", "wb")
        self.p = subprocess.Popen(
            ["docker", "run", "--rm", "-i", "--init", "--platform", "linux/amd64", "--network", "none", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
             "-m", "768m", "--pids-limit", "200", "--name", self.name, "-e", "TZ=EST5", "-e", "PYTHONDONTWRITEBYTECODE=1",
             "-v", f"{REPO / 'learn/hands.py'}:/h/hands.py:ro", "-v", f"{REPO / 'spikes/2a/old.py'}:/s/2a/old.py:ro",
             "-v", f"{folder}:/prog:ro", "-v", f"{out}:/out", IMAGE, "timeout", "-k", "3", str(LIMIT), "python3", "/h/hands.py"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.log, text=True)

    def __call__(self, do, **more):
        try:
            self.p.stdin.write(json.dumps({"do": do, **more}) + "\n")
            self.p.stdin.flush()
            line = self.p.stdout.readline()
        except (BrokenPipeError, ValueError) as e:
            raise Gone(str(e)) from None
        if not line:
            raise Gone("the container ended")
        got = json.loads(line)
        if "error" in got:
            raise Gone(got["error"])
        return got

    def close(self):
        try:
            self.p.stdin.close()
            self.p.wait(15)
        except (OSError, subprocess.TimeoutExpired):
            subprocess.run(["docker", "rm", "-f", self.name], capture_output=True)  # only the one this object started
            self.p.wait(15)
        self.log.close()

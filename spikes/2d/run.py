"""Runs on the Mac: one program, one container, no network. run.py <program> <folder of the program> <new out folder> [script] [folder of learn.py and find7.py]

The script's own first line says where it looks for its helpers. That place is made inside the container only.

The old program is a stranger. It runs as our own user in a private folder, with limits on memory, programs and the size of a file.
Our log stays outside that folder. Files come out through programs/_tools/fetch.py: no links, only normal files, with a limit on size and number.
"""
import os, pathlib, re, shutil, subprocess, sys, tempfile, time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "programs/_tools"))
from fetch import Untrusted, fetch

LOG = 8 << 20  # bytes of the log that we keep. A program can write without end


def command(name, program, script, inside, stage, shared, box):
    e = os.environ.get
    return ["docker", "run", "--rm", "--init", "--platform", "linux/amd64", "--network", "none", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "-m", "2g", "--pids-limit", "400", "--ulimit", f"fsize={64 << 20}", "--log-driver", "none", "--user", f"{os.getuid()}:{os.getgid()}", "-w", "/tmp", "-e", "HOME=/tmp",
            "--name", box, "-e", f"LOOK={e('LOOK', '0.02')}", "-e", "TZ=EST5", "-e", f"N={e('N', '4')}", "-e", "PYTHONDONTWRITEBYTECODE=1",
            "-v", f"{stage}:{inside}:ro", "-v", f"{HERE.parent}:/s:ro", "-v", f"{program.resolve()}:/prog:ro", "-v", f"{shared}:/out",
            e("IMAGE", "1994-emulator:test"), "timeout", "-k", "5", "1200", "python3", f"{inside}/run_wrapped.py", f"{inside}/{script.name}", name, "/s/2d/startup.json"]


def main():
    os.umask(0o077)
    name, program, out, script, helpers = sys.argv[1], *map(pathlib.Path, sys.argv[2:6])
    if out.exists() or out.is_symlink():
        sys.exit(f"{out.name} exists already. A run never writes over another one")
    out.parent.mkdir(parents=True, exist_ok=True)
    top = pathlib.Path(tempfile.mkdtemp(prefix="blind-")).resolve()  # 0700
    stage, shared = top / "stage", top / "shared"
    stage.mkdir()
    shared.mkdir()
    for f in (helpers / "learn.py", helpers / "find7.py", script, HERE / "wrapper/lib.py", HERE / "wrapper/run_wrapped.py"):
        shutil.copy(f, stage / f.name)
    where = re.search(r"sys\.path\.insert\(0,'([^']+)'\)", script.read_text())
    box, t, left, trouble = f"blind-{name}-{os.getpid()}", time.time(), LOG, None
    p = subprocess.Popen(command(name, program, script, where[1] if where else "/helpers", stage, shared, box), stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    try:
        with open(top / "log.txt", "wb") as log:
            while part := p.stdout.read1(1 << 16):
                log.write(part[:left])
                left = max(0, left - len(part))
        code = p.wait()
    finally:
        if p.poll() is None:
            subprocess.run(["docker", "rm", "-f", box], capture_output=True)  # only the one that this run started
            p.wait(30)
    try:
        fetch(top, "shared", out, all=4 << 30, count=20000)
    except Untrusted as e:
        trouble = f"refused: the program left {e}. Files that came out before that are in {out.name}"
        out.mkdir(exist_ok=True)
    shutil.copyfile(top / "log.txt", out / "log.txt")
    shutil.rmtree(top)
    print(name, "exit", code, f"{time.time() - t:.0f} s")
    sys.exit(trouble or code)


if __name__ == "__main__":
    main()

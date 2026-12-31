"""Runs on the Mac: one program, one container, no network. run.py <program> <folder of the program> <new out folder> [script] [folder of learn.py and find7.py]

The script's own first line says where it looks for its helpers. That place is made inside the container only.
"""
import os, pathlib, re, shutil, subprocess, sys, tempfile, time

HERE = pathlib.Path(__file__).resolve().parent
name, program, out, script, helpers = sys.argv[1], *map(pathlib.Path, sys.argv[2:6])
if out.exists():
    sys.exit(f"{out.name} exists already. A run never writes over another one")
out.mkdir(parents=True)
out.chmod(0o777)
stage = pathlib.Path(tempfile.mkdtemp(dir=out.parent))
stage.chmod(0o755)
for f in (helpers / "learn.py", helpers / "find7.py", script, HERE / "wrapper/lib.py", HERE / "wrapper/run_wrapped.py"):
    shutil.copy(f, stage / f.name)
where = re.search(r"sys\.path\.insert\(0,'([^']+)'\)", script.read_text())
inside = where[1] if where else "/helpers"
cmd = ["docker", "run", "--rm", "--init", "--platform", "linux/amd64", "--network", "none", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
       "-m", "2g", "--pids-limit", "400", "--name", f"blind-{name}-{os.getpid()}", "-e", f"LOOK={os.environ.get('LOOK', '0.02')}", "-e", "TZ=EST5", "-e", f"N={os.environ.get('N', '4')}", "-e", "PYTHONDONTWRITEBYTECODE=1",
       "-v", f"{stage}:{inside}:ro", "-v", f"{HERE.parent}:/s:ro", "-v", f"{program.resolve()}:/prog:ro", "-v", f"{out.resolve()}:/out",
       os.environ.get("IMAGE", "1994-emulator:test"), "timeout", "1200", "python3", f"{inside}/run_wrapped.py", f"{inside}/{script.name}", name, "/s/2d/startup.json"]
t = time.time()
with open(out / "log.txt", "wb") as log:
    code = subprocess.run(cmd, stdout=log, stderr=subprocess.STDOUT).returncode
print(name, "exit", code, f"{time.time() - t:.0f} s")
shutil.rmtree(stage)

"""Does start.sh keep its promises? Run it in the test image, with spikes/2a mounted on /s and the programs folder on /m:

docker run --rm --init --network none --cap-drop ALL -v "$PWD/spikes/2a:/s:ro" -v "$PWD/programs:/m:ro" -v "$PWD/emulator:/e:ro" \
  -e PYTHONPATH=/s 1994-emulator:test python3 /e/test_start.py
"""
import os, shutil, subprocess, sys, tempfile, time

from old import MODE, Old, table

bad = 0


def say(name, ok, note):
    global bad
    bad += not ok
    print(f"{'PASS' if ok else 'FAIL'} {name}: {note}", flush=True)


def start(folder, work, settings, *lines, limit="60"):
    """Start it, and look at the machine through the same reader the other tests use."""
    p = object.__new__(Old)
    p.work, p.letters = work, table(437)
    p.proc = subprocess.Popen(["start.sh", folder, work, settings, *lines], env={**os.environ, "LIMIT": limit}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    Old.running.append(p)
    for _ in range(100):
        try:
            p.read(MODE, 1)
            return p
        except OSError:
            if p.proc.poll() is not None:
                return p
            time.sleep(0.1)
    return p


def ends(p):
    p.proc.wait(30)
    return p.proc.returncode, p.proc.stdout.read().decode(errors="replace").strip()


with tempfile.TemporaryDirectory() as d:
    open(f"{d}/HELLO.TXT", "w").write("hello")
    p = start(d, "/tmp/one", "keyboard_layout=us", "dir")
    p.wait_for("HELLO", 10)
    p.type("mount d /etc")
    p.press("Enter", wait=0.6)
    p.type("x:\\prncatch")
    p.press("Enter", wait=0.6)
    text = "\n".join(p.text())
    say("a_folder_starts_and_is_read", "HELLO" in text, "DIR shows the file")
    say("mount_after_the_lock_is_refused", "secure mode" in text.lower(), "MOUNT says secure mode")
    say("the_print_helper_is_in_memory", b"1994PRN1" in p.read(0, 0xA0000), "its mark 1994PRN1 is in the first 640 KB")
    p.stop()

    os.symlink("/etc/passwd", f"{d}/LINK.DBF")
    code, said = ends(start(d, "/tmp/two", "", "dir"))
    say("a_link_is_refused", code == 3 and "LINK.DBF" in said and not os.path.exists("/tmp/two"), said)
    os.unlink(f"{d}/LINK.DBF")

    for n, bad_one in enumerate(["webserver_bind_address=0.0.0.0", "webserver_port=80", "capture_dir=/etc", "serial1=modem", "ipx=on", "cpu_cycles=max",
                                 "cpu_cycles=9999999", "country=", "860", "keyboard_layout=../x", "keyboard_layout=*", "keyboard_layout=po:86x", "keyboard_layout=a:b:860", "machine=svga_s3,x", "nosound=off"]):
        code, said = ends(start(d, f"/tmp/set{n}", f"country=55 {bad_one}", "dir"))
        say("a_setting_that_is_not_on_the_list_is_refused", code == 3 and bad_one in said and not os.path.exists(f"/tmp/set{n}"), said)

    t = time.time()
    code, said = ends(start(d, "/tmp/three", "", "dir", limit="4"))
    say("the_time_limit_stops_it", code == 124 and 3 < time.time() - t < 12, f"ended with {code} after {time.time() - t:.1f} s")

whole = "/tmp/whole"
for part in ("files", "book"):
    shutil.copytree(f"/m/sccv/{part}", whole, dirs_exist_ok=True)
p = start(whole, "/tmp/four", "keyboard_layout=po:860 country=55", "set CLIPPER=F40", "SCCV.EXE")
say("a_real_program_starts", p.wait_for("Clientes", 20), "S.C.C.V. shows its menu")
p.stop()
sys.exit(1 if bad else 0)

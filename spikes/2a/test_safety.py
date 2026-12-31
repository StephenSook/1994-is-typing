"""Safety rules around an old program. Run inside the container.

Each test has a control that shows the check can fail.
"""
import os, socket, sys, tempfile
from old import Old, UnsafeFolder, only_plain_files

bad = 0


def say(name, ok, note):
    global bad
    bad += not ok
    print(f"{'PASS' if ok else 'FAIL'} {name}: {note}")


def mount_answer(lock):
    """Type a MOUNT at the prompt after the start lines. Returns what DOS says and whether D: works after it."""
    with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryDirectory() as outside:
        open(f"{folder}/HELLO.TXT", "w").write("hello")
        open(f"{outside}/SECRET.TXT", "w").write("secret")
        p = Old(folder, ["cls"], work="/tmp/lock", lock=lock)
        try:
            assert p.wait_for("C:\\>"), "no prompt"
            for line in (f"mount d {outside}", "dir d:"):
                p.type(line)
                p.press("Enter", wait=0.6)
            text = "\n".join(x for x in p.text() if x.strip())
        finally:
            p.stop()
        return text


free, locked = mount_answer(False), mount_answer(True)
say("mount_without_the_lock_works (control)", "SECRET" in free, "D: shows the outside file" if "SECRET" in free else free)
say("mount_after_the_lock_is_refused", "SECRET" not in locked and "secure mode" in locked.lower(), locked.replace("\n", " | "))

with tempfile.TemporaryDirectory() as d:
    os.makedirs(f"{d}/SUB")
    open(f"{d}/SUB/A.DBF", "w").write("x")
    only_plain_files(d)
    say("plain_folder_is_accepted (control)", True, "one file in one folder")
    for name, plant in (("link_to_a_file", lambda q: os.symlink("/etc/passwd", q)), ("link_to_a_folder", lambda q: os.symlink("/etc", q)),
                        ("broken_link", lambda q: os.symlink("/nowhere", q)), ("named_pipe", os.mkfifo)):
        q = f"{d}/SUB/PLANTED"
        plant(q)
        try:
            only_plain_files(d)
            say(f"{name}_is_refused", False, "it was accepted")
        except UnsafeFolder as e:
            say(f"{name}_is_refused", True, str(e))
        try:
            Old(d, ["cls"], work="/tmp/never")
            say(f"{name}_never_starts", False, "the emulator started")
        except UnsafeFolder:
            say(f"{name}_never_starts", not os.path.exists("/tmp/never"), "no copy was made")
        os.unlink(q)
    os.symlink(d, "/tmp/linked")
    try:
        only_plain_files("/tmp/linked")
        say("linked_program_folder_is_refused", False, "it was accepted")
    except UnsafeFolder as e:
        say("linked_program_folder_is_refused", True, str(e))

me = os.getuid()
say("runs_as_a_normal_user", me != 0, f"user id {me}")
try:
    open("/p/written", "w")
    say("source_folder_is_read_only", False, "a write worked")
except OSError as e:
    say("source_folder_is_read_only", e.errno == 30, str(e))
routes = open("/proc/net/route").read().splitlines()[1:]
try:
    socket.create_connection(("1.1.1.1", 443), timeout=3)
    say("no_network", False, "a connection left the container")
except OSError as e:
    say("no_network", not routes, f"{e}, {len(routes)} routes")
sys.exit(1 if bad else 0)

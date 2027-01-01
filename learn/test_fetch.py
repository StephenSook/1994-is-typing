"""The files that come out of the container are a stranger's files. python3 learn/test_fetch.py"""
import importlib.util, os, pathlib, sys, tempfile, unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import box
from fetch import Untrusted, fetch
from out import PLAIN

REPO = pathlib.Path(__file__).resolve().parents[1]


class Fetch(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.top = pathlib.Path(self.t.name)
        self.shared, self.secret = self.top / "shared", self.top / "secret.txt"
        (self.shared / "after/SUB").mkdir(parents=True)
        (self.shared / "after/A.DBF").write_bytes(b"one")
        (self.shared / "after/SUB/B.DBF").write_bytes(b"two")
        self.secret.write_text("not for the program")

    def tearDown(self):
        self.t.cleanup()

    def refused(self, **limits):
        with self.assertRaises(Untrusted):
            fetch(self.shared, "after", self.top / "out", **limits)
        for f in (self.top / "out").rglob("*") if (self.top / "out").exists() else []:
            self.assertNotIn(b"not for", f.read_bytes() if f.is_file() else b"")

    def test_normal_files_come_out(self):
        fetch(self.shared, "after", self.top / "out")
        self.assertEqual((self.top / "out/A.DBF").read_bytes(), b"one")
        self.assertEqual((self.top / "out/SUB/B.DBF").read_bytes(), b"two")
        self.assertEqual((self.top / "out").stat().st_mode & 0o777, 0o700)

    def test_a_link_to_a_file_is_refused(self):
        (self.shared / "after/C.DBF").symlink_to(self.secret)
        self.refused()

    def test_a_link_to_a_folder_is_refused(self):
        (self.shared / "after/D").symlink_to(self.top)
        self.refused()

    def test_the_folder_itself_as_a_link_is_refused(self):
        (self.shared / "after").rename(self.shared / "real")
        (self.shared / "after").symlink_to(self.shared / "real")
        self.refused()

    def test_a_pipe_is_refused_and_does_not_hang(self):
        os.mkfifo(self.shared / "after/P.DBF")
        self.refused()

    def test_too_big_too_many_too_deep(self):
        self.refused(file=2)
        self.top.joinpath("out").rename(self.top / "o1")
        self.refused(all=5)
        self.top.joinpath("out").rename(self.top / "o2")
        self.refused(count=2)
        self.top.joinpath("out").rename(self.top / "o3")
        (self.shared / "after" / "/".join("abcdefghijkl")).mkdir(parents=True)
        self.refused()

    def test_our_logs_are_not_where_the_container_writes(self):
        """The real start line, with the start itself taken out."""
        asked = []

        class NoStart:
            def __init__(self, line, **_):
                asked.extend(line)
                self.stderr = open(os.devnull)

        real, box.subprocess.Popen = box.subprocess.Popen, NoStart
        try:
            h = box.Hands("/nowhere", self.top / "run/out", PLAIN)
        finally:
            box.subprocess.Popen = real
        h.log.join(5)
        h.p.stderr.close()
        writable = [v.split(":")[0] for v in asked if v.count(":") == 1 and v.startswith("/")]
        self.assertEqual(writable, [str(h.shared)])
        self.assertNotIn(h.shared, [h.out, *h.out.parents])
        self.assertNotIn(h.out, h.shared.parents)
        for d in (h.shared, h.out):
            self.assertEqual(d.stat().st_mode & 0o777, 0o700)
        self.assertEqual(asked[asked.index("--user") + 1], f"{os.getuid()}:{os.getgid()}")
        self.assertTrue((h.out / "container.log").exists())


class Older(unittest.TestCase):
    """The scripts of the spikes run the same strangers, so they keep the same rules."""

    def script(self, name):
        spec = importlib.util.spec_from_file_location(name, REPO / f"spikes/2d/{name}.py")
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        return m

    def closed(self, words):
        for want in ("--network none", "--cap-drop ALL", "no-new-privileges", "-m 2g", "--pids-limit 400", "--ulimit fsize=67108864", "--log-driver none"):
            self.assertIn(want, words)

    def test_the_box_of_the_blind_test_is_closed(self):
        words = " ".join(self.script("run").command("a", REPO, REPO / "x.py", "/h", "/stage", "/shared", "box"))
        self.closed(words)
        self.assertIn(f"--user {os.getuid()}:{os.getgid()}", words)
        self.assertNotIn("0o777", (REPO / "spikes/2d/run.py").read_text())

    def test_the_box_of_proof_run_is_closed(self):
        words = (REPO / "scripts/proof-run").read_text()
        self.closed(words)
        self.assertIn('--user "$(id -u):$(id -g)"', words)
        self.assertIn('learn/fetch.py "$box" shared "$out"', words)

    def test_the_second_look_follows_no_link(self):
        look = self.script("look")
        with tempfile.TemporaryDirectory() as t:
            top = pathlib.Path(t)
            for part in ("before", "copy/after"):
                (top / part).mkdir(parents=True)
                (top / part / "A.DAT").write_bytes(b"one")
            self.assertEqual(look.compare(top / "before", top / "copy/after"), [])
            (top / "secret").write_bytes(b"not for the program")
            (top / "copy/after/B.DAT").symlink_to(top / "secret")
            with self.assertRaises(look.Untrusted):
                look.compare(top / "before", top / "copy/after")


unittest.main()

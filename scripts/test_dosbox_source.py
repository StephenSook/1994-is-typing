"""The check of the source archive must refuse an archive that only agrees with itself. What is right stands in the script, never in the archive."""
import contextlib, hashlib, io, pathlib, runpy, tarfile, tempfile, unittest
from unittest import mock

M = runpy.run_path(str(pathlib.Path(__file__).resolve().parent / "dosbox-source"), run_name="dosbox_source")
# One byte in place of each file of others. The lists and our own files are right.
FILES = {name: b"x" for name in M["NEEDED"]} | {name: path.read_bytes() for name, path in M["OURS"].items()} | {
    "BINARY.sha256": M["pins"]().encode(),
    "REVISIONS": "".join(f"{commit}  {repo}\n" for repo, commit in (M["REPOS"] | M["PARTS"]).items()).encode(),
}
# The pin that this small archive would need.
SMALL = M["tree"]({name: hashlib.sha256(b"x").hexdigest() for name, body in FILES.items() if body == b"x"})


class Archive(unittest.TestCase):
    def verify(self, files, more=(), modes={}):
        """files = pairs of name and bytes. The list of hashes is always right for them."""
        files = list(files)
        sums = "".join(f"{hashlib.sha256(b).hexdigest()}  {n}\n" for n, b in dict(files).items()).encode()
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "a.tar.gz"
            with tarfile.open(path, "w:gz") as tar:
                for name, body in [*files, ("SHA256SUMS", sums)]:
                    info = tarfile.TarInfo("x")
                    # The short form of a name ends at the first zero. This one holds every character.
                    info.pax_headers, info.size = {"path": name}, len(body)
                    info.mode = modes.get(name, 0o755 if name == "dosbox-source" else 0o644)
                    tar.addfile(info, io.BytesIO(body))
                for member in more:
                    tar.addfile(member)
            with contextlib.redirect_stdout(io.StringIO()):
                M["verify"](path)

    def refused(self, files, why, pin=SMALL, more=(), modes={}):
        with self.assertRaisesRegex(SystemExit, why), mock.patch.dict(M["verify"].__globals__, TREE=pin):
            self.verify(files, more, modes)

    def test_an_archive_without_source_that_agrees_with_itself(self):
        self.refused(FILES.items(), "not the source that is pinned here", pin=M["TREE"])

    def test_the_pinned_files_pass(self):
        with mock.patch.dict(M["verify"].__globals__, TREE=SMALL):
            self.verify(FILES.items())

    def test_one_other_byte_one_more_file_or_one_file_less(self):
        name = "emulators/native/dosbox/src/dosbox.cpp"
        self.refused((FILES | {name: b"y"}).items(), "not the source")
        self.refused((FILES | {"emulators/more.c": b"x"}).items(), "not the source")
        self.refused((FILES | {"zlib-1.3.1.tar.gz": b"y"}).items(), "not the source")

    def test_our_own_files_are_those_of_the_repo(self):
        for name in M["OURS"]:
            with self.subTest(name):
                self.refused((FILES | {name: b"x"}).items(), f"not our own file of today: {name}")

    def test_only_a_readme(self):
        self.refused([("README.md", b"hello")], "not in the archive")

    def test_each_needed_file(self):
        for name in M["NEEDED"]:
            with self.subTest(name):
                self.refused([f for f in FILES.items() if f[0] != name], "not in the archive")

    def test_the_same_name_twice(self):
        self.refused([("build.py", b"other"), *FILES.items()], "twice")
        folder = tarfile.TarInfo("build.py")
        folder.type, folder.mode = tarfile.DIRTYPE, 0o755
        self.refused(FILES.items(), "twice", more=[folder])

    def test_two_files_in_the_name_of_one(self):
        """A name can hold the hash of one file, the end of the line and the name of the next. In a list that is only joined, that one file reads like both."""
        one, two = hashlib.sha256(b"x").hexdigest(), hashlib.sha256(b"y").hexdigest()
        trick = f"emulators/a.c\0{one}\nemulators/b.c"
        others = {name: one for name, body in FILES.items() if body == b"x"}
        good = M["tree"](others | {"emulators/a.c": one, "emulators/b.c": two})
        self.refused((FILES | {trick: b"y"}).items(), "control character", pin=good)
        self.assertNotEqual(M["tree"](others | {trick: two}), good)

    def test_names_that_are_not_plain_paths(self):
        for name, why in (("/etc/x", "plain path"), ("../x", "plain path"), ("emulators/../../x", "plain path"), ("./build.py", "plain path"), ("emulators//x", "plain path"), ("a\nb", "control"), ("a\x1b[2Jb", "control"), ("a\u202eb", "control")):
            with self.subTest(name):
                self.refused((FILES | {name: b"x"}).items(), why)

    def test_nothing_but_files_and_folders(self):
        for kind, link in ((tarfile.SYMTYPE, "build.py"), (tarfile.LNKTYPE, "build.py"), (tarfile.SYMTYPE, "a\nb"), (tarfile.FIFOTYPE, ""), (tarfile.CHRTYPE, "")):
            with self.subTest(f"{kind} {link}"):
                member = tarfile.TarInfo("emulators/more")
                member.type, member.linkname = kind, link
                self.refused(FILES.items(), "control character" if "\n" in link else "not a file and not a folder", more=[member])

    def test_what_nobody_can_read_enter_or_run(self):
        """The bytes are right each time, and nobody can use them."""
        for name in ("emulators/CMakeLists.txt", "build.py", "REVISIONS", "SHA256SUMS"):
            for mode in (0o000, 0o200, 0o400):
                with self.subTest(f"{name} {mode:o}"):
                    self.refused(FILES.items(), f"{name} cannot be read", modes={name: mode})
        for mode in (0o000, 0o644, 0o700):
            folder = tarfile.TarInfo("emulators/src")
            folder.type, folder.mode = tarfile.DIRTYPE, mode
            self.refused(FILES.items(), "emulators/src cannot be entered", more=[folder])
        self.refused(FILES.items(), "right to run dosbox-source", modes={"dosbox-source": 0o644})
        self.refused(FILES.items(), "right to run build.py", modes={"build.py": 0o755})
        self.refused(FILES.items(), "not the source", modes={"emulators/CMakeLists.txt": 0o755})

    def test_another_build_or_revision(self):
        self.refused((FILES | {"BINARY.sha256": b"0  wdosbox.js\n"}).items(), "another build")
        self.refused((FILES | {"REVISIONS": FILES["REVISIONS"].replace(b"e6f4", b"0000")}).items(), "revision for js-dos/emulators")
        self.refused((FILES | {"REVISIONS": FILES["REVISIONS"].replace(b"5285", b"0000")}).items(), "revision for native/dosbox")


if __name__ == "__main__":
    unittest.main()

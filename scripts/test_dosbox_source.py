"""The check of the source archive must refuse an archive that only agrees with itself."""
import contextlib, hashlib, io, pathlib, runpy, tarfile, tempfile, unittest

M = runpy.run_path(str(pathlib.Path(__file__).resolve().parent / "dosbox-source"), run_name="dosbox_source")
FILES = {name: b"x" for name in M["NEEDED"]} | {
    "BINARY.sha256": M["pins"]().encode(),
    "REVISIONS": "".join(f"{commit}  {repo}\n" for repo, commit in M["REPOS"].items()).encode(),
}


class Archive(unittest.TestCase):
    def verify(self, files):
        """files = pairs of name and bytes. The list of hashes is always right for them."""
        files = list(files)
        sums = "".join(f"{hashlib.sha256(b).hexdigest()}  {n}\n" for n, b in dict(files).items()).encode()
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "a.tar.gz"
            with tarfile.open(path, "w:gz") as tar:
                for name, body in [*files, ("SHA256SUMS", sums)]:
                    info = tarfile.TarInfo(name)
                    info.size = len(body)
                    tar.addfile(info, io.BytesIO(body))
            with contextlib.redirect_stdout(io.StringIO()):
                M["verify"](path)

    def refused(self, files, why):
        with self.assertRaisesRegex(SystemExit, why):
            self.verify(files)

    def test_a_whole_archive_passes(self):
        self.verify(FILES.items())

    def test_only_a_readme(self):
        self.refused([("README.md", b"hello")], "not in the archive")

    def test_each_needed_file(self):
        for name in M["NEEDED"]:
            with self.subTest(name):
                self.refused([f for f in FILES.items() if f[0] != name], "not in the archive")

    def test_the_same_name_twice(self):
        self.refused([("build.py", b"other"), *FILES.items()], "twice")

    def test_another_build_or_revision(self):
        self.refused((FILES | {"BINARY.sha256": b"0  wdosbox.js\n"}).items(), "another build")
        self.refused((FILES | {"REVISIONS": FILES["REVISIONS"].replace(b"e6f4", b"0000")}).items(), "revision for js-dos/emulators")


if __name__ == "__main__":
    unittest.main()

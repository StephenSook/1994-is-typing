import json
from pathlib import Path
from subprocess import run
import sys
from tempfile import TemporaryDirectory
import unittest

SCRIPT = Path(__file__).with_name("count_words.py")


class Counts(unittest.TestCase):
    def test_counts_only_and_no_matches_across_files(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            sub = root / "nested"
            sub.mkdir()
            (root / "one.PRG").write_bytes(b"n\x84on\x84oDESCRI\x80\x8eOn\xc6")
            (sub / "two.exe").write_bytes(b"on\xc6o")
            (root / "unused.lib").write_bytes(b"n\x84o")
            (root / "link.prg").symlink_to(root / "one.PRG")
            cmd = [sys.executable, "-I", str(SCRIPT), tmp]
            result = run(cmd, capture_output=True, check=True)
            self.assertEqual(json.loads(result.stdout), {"folder1": {
                "cp850": {"não": 1, "DESCRIÇÃO": 0, "Descrição": 0},
                "cp860": {"não": 2, "DESCRIÇÃO": 1, "Descrição": 0},
            }})
            self.assertEqual(result.stderr, b"")
            (sub / "two.exe").unlink()
            (root / "one.PRG").unlink()
            failed = run(cmd, capture_output=True)
            self.assertNotEqual(failed.returncode, 0)
            self.assertEqual(failed.stdout, b"")


if __name__ == "__main__":
    unittest.main()

"""The deploy script against a made-up AWS and a made-up site. No network and no account."""
import contextlib, gzip, io, pathlib, runpy, unittest
from unittest import mock

HERE = pathlib.Path(__file__).resolve().parent
NEW, OLD = "a" * 12, "b" * 12


def page(commit):
    return f'<meta name="commit" content="{commit}"><script src="/x.js"></script>'.encode()


class Deploy(unittest.TestCase):
    def setUp(self):
        self.d = runpy.run_path(str(HERE / "deploy"), run_name="deploy")
        self.g = self.d["main"].__globals__
        self.ran = []

        def run(*cmd, env=None):
            self.ran.append(cmd)
            return NEW + "\n" if cmd[:2] == ("git", "rev-parse") else "https://x.amplify.app" if cmd[0] == "aws" else ""

        self.g.update(run=run, check=lambda url, commit: [], shutil=mock.Mock())

    def main(self, *args):
        with mock.patch("sys.argv", ["deploy", *args]), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.d["main"]()

    def sent(self):
        return [c for c in self.ran if c[0] == "aws"]

    def test_only_the_whole_word_of_a_person_reaches_production(self):
        for args in (["--env", "production"], ["--env", "production", "--yes"], ["--env", "prod"], ["--env", "production", "--check", ""], ["--check", "", "--env", "production", "--yes-production"], ["--check", ""],
                     ["--check", "x.amplify.app"], ["--check", "https://x.amplify.app", "--env", "production", "--yes-production"], ["--yes-production"], ["--commit", "HEAD"]):
            with self.subTest(args), self.assertRaises(SystemExit) as stop:
                self.main(*args)
            self.assertNotIn(stop.exception.code, (0, None), args)
            self.assertEqual(self.sent(), [], args)

    def test_what_is_allowed(self):
        self.main("--check", "https://x.amplify.app", "--commit", "HEAD~1")
        self.assertEqual(self.sent(), [])
        self.main()
        self.assertEqual(self.sent()[-1][-1], "preview")
        self.main("--env", "production", "--yes-production")
        self.assertEqual(self.sent()[-1][-1], "production")

    def site(self, answers):
        d = runpy.run_path(str(HERE / "deploy"), run_name="deploy")
        d["check"].__globals__["get"] = lambda url, encoding="identity": (200, "", b"x") if url.endswith(".js") else answers(encoding)
        with contextlib.redirect_stdout(io.StringIO()):
            return d["check"]("https://x.amplify.app", NEW)

    def test_the_copy_that_browsers_get_is_looked_at_too(self):
        def same(encoding):
            return (200, "", page(NEW)) if encoding == "identity" else (200, "gzip", gzip.compress(page(NEW)))
        self.assertEqual(self.site(same), [])
        # The edge keeps one copy for each list of encodings. Only the one for browsers is old here.
        bad = self.site(lambda e: (200, "gzip", gzip.compress(page(OLD))) if "br" in e else same(e))
        self.assertTrue(any("another commit" in b for b in bad), bad)
        bad = self.site(lambda e: (200, "br", b"not packed") if "br" in e else same(e))
        self.assertTrue(any("unreadable" in b for b in bad), bad)


if __name__ == "__main__":
    unittest.main()

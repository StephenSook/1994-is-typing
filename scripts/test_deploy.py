"""The deploy script against a made-up AWS, a made-up build and a site on this computer. No account, and nothing goes out."""
import base64, gzip, hashlib, http.server, os, pathlib, re, runpy, subprocess, sys, tempfile, threading, unittest
from unittest import mock

HERE = pathlib.Path(__file__).resolve().parent
ADDRESS = "https://x.amplify.app"
# Words that may be seen by nobody.
MARK = "PRIVATE-MARK"

# Runs the real script in a repo of its own. Only the address leads to this computer, and nobody waits.
DRIVER = f"""
import os, pathlib, runpy, sys
d = runpy.run_path({str(HERE / 'deploy')!r}, run_name="deploy")
g = d["main"].__globals__
g["ROOT"] = pathlib.Path(os.environ["REPO"])
g["DIST"] = g["ROOT"] / "apps" / "web" / "dist"
g["REST"] = float(os.environ.get("REST_SECONDS", 60))
g["time"].sleep = lambda seconds: None
real = g["get"]
g["get"] = lambda url, *more: real(url.replace({ADDRESS!r}, os.environ["SITE_URL"]), *more)
sys.argv[0] = "deploy"
d["main"]()
"""
PNPM = """#!/usr/bin/env python3
import os, pathlib, subprocess, sys
# Somebody moves the branch of the repo to another commit as soon as the build begins.
if os.environ.get("RACE"):
    subprocess.run(["git", "checkout", "-q", os.environ["RACE"]], cwd=os.environ["REPO"], check=True)
if "build" in sys.argv:
    web = pathlib.Path("apps/web"); dist = web / "dist"
    (dist / "assets").mkdir(parents=True); (dist / "proof").mkdir()
    commit, code = os.environ["COMMIT_ID"], (web / "main.js").read_text()
    (dist / "index.html").write_text(f'<!doctype html><meta name="commit" content="{commit}"><script type="module" src="/assets/main.js"></script><link rel="stylesheet" href="/assets/main.css">')
    (dist / "assets/main.js").write_text('import{a}from"./words.js";import("./late.js");' + code)
    (dist / "assets/words.js").write_text("export const a=1")
    (dist / "assets/late.js").write_text("late()")
    (dist / "assets/main.css").write_text("a{src:url(/assets/a.woff2)}")
    (dist / "assets/a.woff2").write_bytes(bytes(range(256)))
    (dist / "proof/index.html").write_text("<!doctype html>proof")
"""
AWS = f"""#!/usr/bin/env python3
import os, shutil, sys
shutil.copytree(sys.argv[sys.argv.index("--prebuilt") + 1], os.environ["SITE"])
print('Deploying to App "{MARK}"')
print("✓ Files uploaded in 1.7s {MARK}")
print("  ✓ Built in 0.7s")
print("  Monitor:  https://console.aws.amazon.com/{MARK}?X-Amz-Signature={MARK}")
print("  Visit:    {ADDRESS}?token={MARK}")
print("  AMPLIFY_BACKEND_PUBLISHABLE_KEY: {MARK}")
if os.environ.get("BACKEND"):
    print("✓ Backend READY at https://a-1.backend.amplify.app")
print("Warning {MARK}", file=sys.stderr)
if os.environ.get("AWS_FAILS"):
    sys.exit("An error occurred (AccessDenied) when calling the CreateDeployment operation: {MARK}")
"""


class Site(http.server.ThreadingHTTPServer):
    """Serves what was sent up, in the forms of the edge. `wrong` changes one answer, by name and maybe by form."""

    def __init__(self, folder):
        self.folder, self.wrong, self.asked = folder, {}, []
        super().__init__(("127.0.0.1", 0), Answer)
        threading.Thread(target=self.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server_port}"


class Answer(http.server.BaseHTTPRequestHandler):
    def log_message(self, *words): pass

    def do_GET(self):
        site, form = self.server, self.headers["Accept-Encoding"]
        name = self.path.split("?")[0].lstrip("/")
        name += "index.html" if name == "" or name.endswith("/") else ""
        site.asked.append(self.path)
        file = site.folder / name
        body = site.wrong.get((name, form), site.wrong.get(name, file.read_bytes() if file.is_file() else None))
        self.send_response(404 if body is None else 200)
        if body is not None and "gzip" in form:
            body = gzip.compress(body)
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body or b"")))
        self.end_headers()
        self.wfile.write(body or b"")


class Deploy(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = pathlib.Path(tmp.name).resolve()
        self.repo, self.bin = self.tmp / "repo", self.tmp / "bin"
        self.site = Site(self.tmp / "site")
        self.addCleanup(self.site.server_close)
        self.addCleanup(self.site.shutdown)
        self.bin.mkdir()
        for name, code in (("pnpm", PNPM), ("aws", AWS)):
            (self.bin / name).write_text(code)
            (self.bin / name).chmod(0o755)
        (self.repo / "apps" / "web").mkdir(parents=True)
        self.git("init", "-q", "-b", "main")
        (self.repo / ".gitignore").write_text("dist/\ntarget/\n.env*\n")
        self.a, self.b = self.commit("first()"), self.commit("second()")
        self.git("checkout", "-q", self.a)

    def git(self, *args):
        who = {"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}
        return subprocess.run(["git", *args], cwd=self.repo, env={**os.environ, **who}, check=True, capture_output=True, text=True).stdout.strip()

    def commit(self, code):
        (self.repo / "apps" / "web" / "main.js").write_text(code)
        self.git("add", ".")
        self.git("commit", "-q", "-m", code)
        return self.git("rev-parse", "HEAD")

    def deploy(self, *args, **env):
        """Gives the exit code and every word that anybody could see."""
        done = subprocess.run([sys.executable, "-B", "-c", DRIVER, *args], capture_output=True, text=True, env={
            **{k: v for k, v in os.environ.items() if not k.startswith(("VITE_", "GIT_"))}, "PATH": f"{self.bin}:{os.environ['PATH']}", "REPO": str(self.repo), "SITE": str(self.site.folder), "SITE_URL": self.site.url, **env})
        return done.returncode, done.stdout + done.stderr

    def sent(self):
        return self.site.folder.exists()

    def good(self, said):
        code, words = said
        self.assertEqual(code, 0, words)
        self.assertIn("OK https://x.amplify.app", words)
        return words

    def bad(self, said, why):
        code, words = said
        self.assertNotEqual(code, 0, words)
        self.assertNotIn("\nOK ", words)
        self.assertRegex(words, why)

    def test_a_good_deploy_names_the_files_it_compared(self):
        words = self.good(self.deploy())
        first, other = re.search(r"build: 5\n(.+?)\nother files.*?: 2\n(.+?)\nOK", words, re.S).groups()
        self.assertEqual(first.split(), ["assets/a.woff2", "assets/main.css", "assets/main.js", "assets/words.js", "index.html"])
        self.assertEqual(other.split(), ["assets/late.js", "proof/index.html"])
        self.assertIn("7 of 7 files compared", words)
        kept = (self.repo / "target" / "deploys" / f"{self.a[:12]}.sha256").read_text()
        self.assertIn(hashlib.sha256(b"export const a=1").hexdigest() + "  assets/words.js\n", kept)
        self.assertEqual(len(kept.splitlines()), 7)

    def test_the_address_of_a_backend_is_not_the_page(self):
        self.good(self.deploy(BACKEND="1"))

    def test_a_page_in_the_place_of_the_script(self):
        self.good(self.deploy())
        self.site.wrong["assets/main.js"] = (self.site.folder / "index.html").read_bytes()
        self.bad(self.deploy("--check", ADDRESS), r"assets/main\.js \(identity\): .*a page of HTML in the place of a file")

    def test_an_old_script(self):
        self.good(self.deploy())
        self.site.wrong["assets/main.js"] = b"old()"
        self.bad(self.deploy("--check", ADDRESS), r"assets/main\.js .*other bytes")

    def test_a_script_that_only_another_script_names(self):
        self.good(self.deploy())
        self.site.wrong["assets/words.js"] = b"old()"
        self.bad(self.deploy("--check", ADDRESS), r"assets/words\.js \(identity\).*other bytes")

    def test_only_the_form_that_browsers_get_is_old(self):
        self.good(self.deploy())
        for name in ("index.html", "assets/main.js"):
            with self.subTest(name):
                self.site.wrong = {(name, "gzip, deflate, br, zstd"): b"old"}
                self.bad(self.deploy("--check", ADDRESS), rf"{re.escape(name)} \(gzip, deflate, br, zstd\): other bytes")

    def test_a_file_that_the_first_page_does_not_need(self):
        self.good(self.deploy())
        self.site.wrong["proof/index.html"] = b"<!doctype html>old"
        self.bad(self.deploy("--check", ADDRESS), r"proof/index\.html .*other bytes")

    def test_a_missing_file_and_another_commit(self):
        self.good(self.deploy())
        self.bad(self.deploy("--check", ADDRESS, "--commit", self.b), f"index.html .*from commit {self.a[:12]}")
        (self.site.folder / "assets" / "late.js").unlink()
        self.bad(self.deploy("--check", ADDRESS), "late.js .*status 404")

    def test_what_there_was_no_time_for_is_named(self):
        words = self.good(self.deploy(REST_SECONDS="0"))
        self.assertRegex(words, r"NOT COMPARED.*: 2\n  assets/late\.js  proof/index\.html\n")
        self.assertIn("5 of 7 files compared", words)

    def test_somebody_moves_the_branch_while_it_builds(self):
        self.good(self.deploy(RACE=self.b))
        self.assertEqual(self.git("rev-parse", "HEAD"), self.b)
        sent = (self.site.folder / "index.html").read_text(), (self.site.folder / "assets" / "main.js").read_text()
        self.assertIn(self.a[:12], sent[0])
        self.assertIn("first()", sent[1])

    def test_no_list_then_the_commit_is_built_again(self):
        self.good(self.deploy())
        (self.repo / "target" / "deploys" / f"{self.a[:12]}.sha256").unlink()
        self.assertIn("7 files built from", self.good(self.deploy("--check", ADDRESS)))
        self.assertIn("compared with the list", self.good(self.deploy("--check", ADDRESS)))

    def test_what_is_in_no_commit_stops_it(self):
        (self.repo / "apps" / "web" / ".env.production").write_text("VITE_BACKEND_URL=x")
        self.bad(self.deploy(), r"\.env\.production")
        (self.repo / "apps" / "web" / ".env.production").unlink()
        (self.repo / "new.txt").write_text("x")
        self.bad(self.deploy(), "not in a commit")
        self.assertFalse(self.sent())

    def test_private_words_stay_private(self):
        words = self.good(self.deploy())
        self.assertNotIn(MARK, words)
        self.assertIn("✓ Built in 0.7s", words)
        words = self.good(self.deploy("--check", f"https://x.amplify.app/?signed={MARK}"))
        self.assertNotIn(MARK, words)
        # It is still sent along, or the site would not answer.
        self.assertIn(f"/assets/main.js?signed={MARK}", self.site.asked)
        self.site.wrong["assets/main.js"] = b"old"
        for args in (["--check", f"https://x.amplify.app/?signed={MARK}"], ["--check", f"https://name:{MARK}@127.0.0.1:1/a b?signed={MARK}"]):
            code, words = self.deploy(*args)
            self.assertNotEqual(code, 0)
            self.assertNotIn(MARK, words)

    def test_a_deploy_that_fails_says_only_the_kind_of_error(self):
        said = self.deploy(AWS_FAILS="1")
        self.bad(said, r"An error occurred \(AccessDenied\) when calling the CreateDeployment operation\n")
        self.assertNotIn(MARK, said[1])

    def test_only_the_whole_word_of_a_person_reaches_production(self):
        for args in (["--env", "production"], ["--env", "production", "--yes"], ["--env", "prod"], ["--env", "production", "--check", ""], ["--check", "", "--env", "production", "--yes-production"], ["--check", ""],
                     ["--check", "x.amplify.app"], ["--check", ADDRESS, "--env", "production", "--yes-production"], ["--yes-production"], ["--commit", "HEAD"]):
            with self.subTest(args):
                self.assertNotEqual(self.deploy(*args)[0], 0)
                self.assertFalse(self.sent())
        self.assertRegex(self.good(self.deploy("--env", "production", "--yes-production")), r"\+ aws .* --env production\n")

    def test_the_forms_of_the_edge(self):
        d = runpy.run_path(str(HERE / "deploy"), run_name="deploy")
        for kind, body in (("", b"hello"), ("gzip", gzip.compress(b"hello")), ("br", base64.b64decode("CwKAaGVsbG8D"))):
            self.assertEqual(d["unpacked"](kind, body), b"hello", kind)
        for kind, body in (("gzip", b"not packed"), ("br", b"not packed"), ("other", b"hello")):
            self.assertIsNone(d["unpacked"](kind, body), kind)
        # Without the one program that opens the form of the browsers nothing may look good.
        with mock.patch.dict(os.environ, PATH=str(self.bin)), self.assertRaisesRegex(SystemExit, "Node"):
            d["unpacked"]("br", b"x")


if __name__ == "__main__":
    unittest.main()

"""Small HTTPS client for the deployed Data API and sign-in of the test app. Standard library only.

Nothing here opens a database connection. `admin()` does, through the documented `db query` command,
and is used only to put test shops in place and to look at them afterwards.
Keys, passwords and tokens stay in memory or in SECRET_DIR, and are never printed.
"""
import datetime, hashlib, hmac, http.client, json, os, pathlib, secrets, subprocess, threading, urllib.parse

APP, ENV, REGION = "deploy-test-spike", "preview", "us-east-1"
HERE = pathlib.Path(__file__).resolve().parent
SECRET_DIR = pathlib.Path(os.environ.get("SPIKE_2E_DIR") or pathlib.Path.home() / ".cache" / "spike-2e")
AWS_ENV = {**os.environ, "AWS_PAGER": "", "AWS_AMPLIFY_TELEMETRY": "0", "AWS_DEFAULT_REGION": REGION, "AWS_REGION": REGION}


def aws(*args, stdin=None):
    r = subprocess.run(["aws", *args], capture_output=True, text=True, env=AWS_ENV, input=stdin, cwd=HERE / "app")
    if r.returncode:
        raise SystemExit(f"aws {' '.join(args[:3])} failed ({r.returncode}): {r.stderr.strip()[-600:]}")
    return r.stdout


def gen3(*args, stdin=None):
    return aws("amplifygen3", *args, "--app", APP, "--env", ENV, stdin=stdin)


class Answer:
    def __init__(self, status, headers, raw):
        self.status, self.headers, self.raw = status, headers, raw
        try:
            self.body = json.loads(raw) if raw else None
        except ValueError:
            self.body = raw.decode("utf-8", "replace")

    @property
    def code(self):
        return self.body.get("code") if isinstance(self.body, dict) else None

    def __repr__(self):
        return f"{self.status} {self.code or ''} {str(self.body)[:200]}"


class Backend:
    def __init__(self):
        info = json.loads(gen3("backend", "info", "--output", "json"))
        self.url, self.key = info["BackendUrl"].rstrip("/"), info["PublishableKey"]
        self.host = urllib.parse.urlparse(self.url).netloc
        self.local = threading.local()

    def send(self, method, path, body=None, headers=None, key=True, raw=None):
        """One request over HTTPS. Never sent twice, so a refusal is the real first answer."""
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        h = {"User-Agent": "spike-2e", "Accept": "application/json", **({"apikey": self.key} if key else {}),
             **({"Content-Type": "application/json"} if data is not None else {}), **(headers or {})}
        conn = getattr(self.local, "conn", None)
        for fresh in (conn is None, True):
            if fresh:
                conn = self.local.conn = http.client.HTTPSConnection(self.host, timeout=60)
            try:
                conn.request(method, path, body=data, headers=h)
                r = conn.getresponse()
                return Answer(r.status, {k.lower(): v for k, v in r.getheaders()}, r.read())
            except (http.client.RemoteDisconnected, http.client.CannotSendRequest, BrokenPipeError, ConnectionResetError):
                conn.close()
                if fresh:
                    raise

    def rpc(self, name, args, headers=None, **kw):
        return self.send("POST", f"/rest/rpc/{name}", args, headers, **kw)

    def sign_in(self, email, password):
        """The documented flow: sign in, keep the cookie, ask for the short-lived token."""
        a = self.send("POST", "/auth/sign-in/email", {"email": email, "password": password})
        if a.status != 200:
            raise SystemExit(f"sign-in failed: {a.status} {a.code}")
        cookies = "; ".join(c.split(";")[0].strip() for c in a.headers.get("set-cookie", "").split(", ") if "=" in c.split(";")[0])
        t = self.send("GET", "/auth/token", headers={"Cookie": cookies, "Origin": self.url})
        if t.status != 200 or not (t.body or {}).get("token"):
            raise SystemExit(f"no token: {t.status} {t.code}")
        return t.body["token"]

    def signed_rpc(self, name, args):
        """As service_role: an AWS signature and no key. This is what the machine side of the test uses."""
        creds = json.loads(aws("configure", "export-credentials", "--format", "process")) if not hasattr(self, "creds") else self.creds
        self.creds = creds
        path, body = f"/rest/rpc/{name}", json.dumps(args).encode()
        now = datetime.datetime.now(datetime.timezone.utc)
        stamp, day = now.strftime("%Y%m%dT%H%M%SZ"), now.strftime("%Y%m%d")
        h = {"host": self.host, "x-amz-date": stamp, "x-amz-content-sha256": hashlib.sha256(body).hexdigest()}
        if creds.get("SessionToken"):
            h["x-amz-security-token"] = creds["SessionToken"]
        names = ";".join(sorted(h))
        canonical = "\n".join(["POST", path, "", *[f"{k}:{h[k]}" for k in sorted(h)], "", names, h["x-amz-content-sha256"]])
        scope = f"{day}/{REGION}/amplifygen3/aws4_request"
        text = "\n".join(["AWS4-HMAC-SHA256", stamp, scope, hashlib.sha256(canonical.encode()).hexdigest()])
        k = ("AWS4" + creds["SecretAccessKey"]).encode()
        for part in (day, REGION, "amplifygen3", "aws4_request"):
            k = hmac.new(k, part.encode(), hashlib.sha256).digest()
        sig = hmac.new(k, text.encode(), hashlib.sha256).hexdigest()
        h.pop("host")
        h["Authorization"] = f"AWS4-HMAC-SHA256 Credential={creds['AccessKeyId']}/{scope}, SignedHeaders={names}, Signature={sig}"
        return self.send("POST", path, headers=h, key=False, raw=body)


def admin(sql):
    """Fixture and check only. Runs as the table owner, which row level security does not stop."""
    return json.loads(gen3("db", "query", sql, "--output", "json") or "null")


def password(name):
    SECRET_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    f = SECRET_DIR / f"{name}.password"
    if not f.exists():
        f.touch(mode=0o600)
        f.write_text(secrets.token_urlsafe(18))
    return f.read_text()


def user(name):
    """A confirmed test user, made with the documented command. The password goes in on stdin."""
    email = f"{name}@example.com"
    found = json.loads(gen3("backend", "user", "list", "--email", email, "--output", "json"))["Items"]
    for u in found:
        if u["Email"] == email:
            return u["Id"], email
    out = json.loads(gen3("backend", "user", "create", "--email", email, "--email-verified", "--output", "json", stdin=password(name)))
    return out["Id"], email

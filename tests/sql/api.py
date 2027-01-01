#!/usr/bin/env python3
"""The Data API on this computer, for tests: a throwaway database with every migration, behind the addresses that Amplify serves.

  python3 tests/sql/api.py       prints one line of JSON ({url, gatekeeper, checker, sha, object}) and serves until its input closes

It is a stand-in and knows only what our calls need: POST /rest/rpc/<name> with a JSON object. A request with an AWS signature
runs as service_role, a bearer `test:<id>` as that person, and one with only a key as anon. It checks no signature.
Nothing in a test against it proves that the real Data API behaves the same. That is what the first run on AWS is for.
"""
import http.server, json, re, sys, threading

import run

GATE, CHECK = "1" * 64, "2" * 64


def value(v, kind):
    if v is None:
        return "null"
    if kind.endswith("[]") and isinstance(v, list):
        return f"array(select jsonb_array_elements_text({run.lit(v)}::jsonb))::{kind}"
    if kind in ("json", "jsonb"):
        return f"{run.lit(json.dumps(v, ensure_ascii=False))}::{kind}"
    return f"{run.lit(v)}::{kind}"


class Api(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        pass

    def say(self, status, body):
        data = body.encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.say(200, "null") if self.path == "/auth/get-session" else self.say(404, "{}")

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("content-length") or 0))
        name = re.fullmatch(r"/rest/rpc/(\w+)", self.path)
        takes = self.server.functions.get(name[1]) if name else None
        args = json.loads(body or b"{}")
        if takes is None or not set(args) <= set(takes):
            return self.say(404, json.dumps({"code": "PGRST202", "message": "no such function with these arguments", "details": None, "hint": None}))
        by, uid = self.headers.get("authorization") or "", ""
        if by.startswith("AWS4-HMAC-SHA256 "):
            role = "service_role"
        elif by.startswith("Bearer test:"):
            role, uid = "authenticated", by[12:]
        elif self.headers.get("apikey"):
            role = "anon"
        else:
            return self.say(401, json.dumps({"code": "401", "message": "no key", "details": None, "hint": None}))
        call = f"public.{name[1]}({', '.join(f'{k} => {value(v, takes[k])}' for k, v in args.items())})"
        ok, out = self.server.psql(f"""begin;
select set_config('request.method', 'POST', true), set_config('test.uid', {run.lit(uid)}, true) \\g /dev/null
set local role {role};
select coalesce(to_jsonb({call}), 'null');
commit;
""")
        if ok:
            return self.say(200, out.strip() or "null")
        code = (re.search(r"(?:ERROR|FATAL):\s+(\w{5}):\s+(.*)", out) or [None, "XX000", out[-300:]])
        details = re.search(r"^DETAIL:\s+(.*)", out, re.M)
        status = int(code[1][2:]) if re.fullmatch(r"PT\d{3}", code[1]) else {"42501": 401 if role == "anon" else 403, "42883": 404}.get(code[1], 400)
        self.say(status, json.dumps({"code": code[1], "message": code[2], "details": details and details[1], "hint": None}))


class Web(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, pg):
        super().__init__(("127.0.0.1", 0), Api)
        self.pg = pg
        rows = pg.sql(run.BASE, "-c", """select p.proname, a.name, format_type(a.kind, null) from pg_proc p
            left join lateral unnest(p.proargnames, p.proargtypes::oid[]) a(name, kind) on a.kind is not null where p.pronamespace = 'public'::regnamespace""")
        self.functions = {}
        for f, arg, kind in (r.split("|") for r in rows.splitlines()):
            self.functions.setdefault(f, {}).update({arg: kind} if arg else {})

    def psql(self, text):
        r = run.subprocess.run([self.pg.bin / "psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-U", "postgres", "-d", run.BASE, "-f", "-"],
                               env=self.pg.env, input=text, capture_output=True, text=True)
        return r.returncode == 0, r.stdout if r.returncode == 0 else r.stderr


def main():
    with run.Server() as pg:
        run.platform(pg, run.BASE)
        for f in run.migrations():
            pg.sql(run.BASE, "-1", "-f", f, user=run.OWNER)
        run.tools(pg, run.BASE)
        # The clean book of SCCV with its 22 records, as our own reader finds them.
        seed = run.subprocess.run(["node", str(run.ROOT / "functions/shared/seed.ts"), "sccv"], capture_output=True, text=True, check=True).stdout
        start = json.loads(seed)["start"]
        pg.sql(run.BASE, "-c", f"select private.put_program(t.given('manifest'), t.given('form'), t.given('map'), {run.lit(start)}::jsonb), t.keys()")
        web = Web(pg)
        threading.Thread(target=web.serve_forever, daemon=True).start()
        print(json.dumps({"url": f"http://127.0.0.1:{web.server_port}", "gatekeeper": GATE, "checker": CHECK, "sha": start["sha"], "object": start["object"]}), flush=True)
        sys.stdin.read()
        web.shutdown()


if __name__ == "__main__":
    main()

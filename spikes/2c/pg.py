"""One open psql inside the test's own Postgres container. No client library is needed on this side."""
import json, subprocess

NAME = "plug-pg"


class Refused(Exception):
    """The database said no. The text is its own message."""


def lit(v):
    if v is None:
        return "null"
    if isinstance(v, (bool, int)):
        return str(v).lower()
    text = v if isinstance(v, str) else json.dumps(v)
    return "'" + text.replace("'", "''") + "'"


class Pg:
    def __init__(self, database, user="postgres"):
        self.p = subprocess.Popen(
            ["docker", "exec", "-i", NAME, "sh", "-c", f"exec psql -X -q -A -t -v VERBOSITY=terse -U {user} -d {database} 2>&1"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)

    def run(self, sql):
        """Run one statement and give back its lines."""
        self.p.stdin.write(sql.rstrip().rstrip(";") + ";\n\\echo --end--\n")
        self.p.stdin.flush()
        out = []
        for line in self.p.stdout:
            if line == "--end--\n":
                break
            out.append(line.rstrip("\n"))
        else:
            raise SystemExit("psql stopped: " + " ".join(out))
        for line in out:
            if "ERROR:" in line:
                raise Refused(line.split("ERROR:", 1)[1].strip())
        return out

    def call(self, name, *args):
        """Call one function that gives back JSON or nothing."""
        out = self.run(f"select to_jsonb({name}({', '.join(map(lit, args))}))" if name not in ("start_checking", "machine_ready")
                       else f"select {name}({', '.join(map(lit, args))})")
        return json.loads(out[0]) if out and out[0] else None

    def one(self, sql):
        out = self.run(sql)
        return json.loads(out[0]) if out and out[0] else None

    def close(self):
        self.p.stdin.close()
        self.p.wait(5)
        self.p.stdout.close()

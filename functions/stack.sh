#!/usr/bin/env bash
# The whole database on Amplify's own stack on this computer: every migration, one program and two callers, in the way the cloud gets them.
# Usage: functions/stack.sh FOLDER   (a new folder under your home, or one that this script made). It needs Docker, the AWS CLI and `make wasm`.
# It starts from an empty database each time. The last line is for the tests:  STACK='<that line>' pnpm --filter gatekeeper test:real
# To take it away again: cd FOLDER && aws amplifygen3 local destroy
set -euo pipefail
export AWS_PAGER="" AWS_AMPLIFY_TELEMETRY=0
here=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$1" && cd "$1"
if [ -e amplify.local.json ]; then
  # Only what this script made itself.
  grep -q '"1994-stack"' amplify.jsonc
  aws amplifygen3 local destroy --yes > /dev/null
fi
echo '{ "name": "1994-stack", "backend": {} }' > amplify.jsonc
rm -rf migrations && cp -R "$here/migrations" .
aws amplifygen3 local run --output json > run.json
# These two keys open nothing outside this computer.
gate=$(printf '1%.0s' {1..64}) check=$(printf '2%.0s' {1..64})
node "$here/functions/shared/seed.ts" sccv | python3 -I -c '
import hashlib, json, sys
seed = json.load(sys.stdin)
lit = lambda v: "$seed$" + json.dumps(v, ensure_ascii=False) + "$seed$::jsonb"
# One line for each step. Only the last one has the address.
run = next(d for d in (json.loads(l).get("data", {}) for l in open("run.json") if l.strip()) if "endpoint" in d)
with open("seed.sql", "w") as f:
    print("select private.put_program(" + ", ".join(lit(seed[k]) for k in ("manifest", "form", "map", "start")) + ");", file=f)
    for name, key in zip(("gatekeeper", "checker"), sys.argv[1:]):
        print(f"select private.put_caller({name!r}, {hashlib.sha256(key.encode()).hexdigest()!r});", file=f)
    # All tests come from one address, which could open only a few shops.
    print("update private.settings set opens_a_minute = 1000, opens_an_hour = 1000;", file=f)
with open("at.json", "w") as f:
    json.dump({"url": run["endpoint"], "publicKey": run["publishable_key"], "gatekeeper": sys.argv[1], "checker": sys.argv[2], "sha": seed["start"]["sha"], "object": seed["start"]["object"]}, f)
' "$gate" "$check"
aws amplifygen3 local db query --all-results --file seed.sql > /dev/null
cat at.json

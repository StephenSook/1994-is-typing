#!/usr/bin/env bash
# Everything of the backend, from an empty AWS account to an address that takes a save. Safe to run again: each step brings what is new and keeps the data.
# Usage: PAGES=https://a.example,https://b.example functions/live.sh FOLDER DOSBOX_ARCHIVE
#   PAGES           the addresses that the page is opened from
#   FOLDER          a place for what it builds, under your home and outside the repo
#   DOSBOX_ARCHIVE  see machine/build.sh
# It needs Docker, the AWS CLI with a sign-in, zig with cargo-zigbuild, and `make wasm`. At the end it prints the three addresses for the page.
# The backend is an app of its own, so a deploy of the site never touches the database, and the other way round.
set -euo pipefail
export AWS_PAGER="" AWS_AMPLIFY_TELEMETRY=0 AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 CI=true
: "${PAGES:?}" "${1:?}" "${2:?}"
here=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$1" && work=$(cd "$1" && pwd) && dosbox=$(cd "$(dirname "$2")" && pwd)/$(basename "$2")
APP=1994-is-typing-backend ENVIRONMENT=preview
say() { printf '\n== %s\n' "$*" >&2; }
field() { python3 -I -c 'import json, sys; d = json.load(sys.stdin); print(next(v for v in (d.get(k) for k in sys.argv[1:]) if v))' "$@"; }

aws sts get-caller-identity --query Account --output text > /dev/null

say "1 of 6: the program, as the database and the store get it"
node "$here/functions/shared/seed.ts" sccv "$work/start" > "$work/seed.json"

say "2 of 6: the database, with every migration (the first time can take an hour)"
mkdir -p "$work/backend/site" && cd "$work/backend"
echo '<!doctype html><title>1994 Is Typing</title><p>Here is only the database.' > site/index.html
python3 -I - "$APP" "$PAGES" > amplify.jsonc <<'PY'
import json, sys
print(json.dumps({"name": sys.argv[1], "backend": {"auth": {"appName": "1994 Is Typing", "emailAndPassword": {"enabled": True}, "trustedOrigins": sys.argv[2].split(",")}}}))
PY
rm -rf migrations && cp -R "$here/migrations" .
aws amplifygen3 deploy --app "$APP" --prebuilt site --env "$ENVIRONMENT" --yes > "$work/deploy.txt"
aws amplifygen3 backend info --app "$APP" --env "$ENVIRONMENT" --output json > "$work/info.json"
BACKEND_URL=$(field BackendUrl < "$work/info.json") BACKEND_KEY=$(field PublishableKey < "$work/info.json")
BRANCH_ARN=$(aws amplifygen3 branch list --app "$APP" --env "$ENVIRONMENT" --output json | grep -oE 'arn:aws:amplifygen3:[^"]+/branch/[^"]+' | sort -u)
[ "$(wc -l <<< "$BRANCH_ARN")" -eq 1 ] || { echo "there is more than one branch: $BRANCH_ARN" >&2; exit 1; }

say "3 of 6: the two keys, and the program in the database"
"$here/functions/keys.sh" > "$work/seed.sql"
python3 -I - "$work/seed.json" >> "$work/seed.sql" <<'PY'
import json, sys
seed = json.load(open(sys.argv[1]))
print("select private.put_program(" + ", ".join("$seed$" + json.dumps(seed[k], ensure_ascii=False) + "$seed$::jsonb" for k in ("manifest", "form", "map", "start")) + ");")
PY
aws amplifygen3 db query --app "$APP" --branch-arn "$BRANCH_ARN" --all-results --file "$work/seed.sql" > /dev/null

say "4 of 6: the picture of the machine"
"$here/machine/build.sh" "$work/machine" "$dosbox"
MACHINE_IMAGE=$("$here/machine/deploy.sh" "$work/machine" | tail -1)

say "5 of 6: the Gatekeeper, the checker and the sweep"
export BACKEND_URL BACKEND_KEY BRANCH_ARN MACHINE_IMAGE PAGES
"$here/functions/deploy.sh" > "$work/outputs.txt"
output() { awk -v k="$1" '$1 == k { print $2 }' "$work/outputs.txt"; }

say "6 of 6: the book that every new shop starts with"
aws s3 cp --only-show-errors "$work/start" "s3://$(output Books)/$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1]))["start"]["object"])' "$work/seed.json")"

printf 'VITE_BACKEND_URL=%s\nVITE_BACKEND_KEY=%s\nVITE_GATE_URL=%s\n' "$BACKEND_URL" "$BACKEND_KEY" "$(output Gate)"

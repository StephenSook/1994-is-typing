#!/usr/bin/env bash
# Makes the two keys that the Gatekeeper and the checker show to the database. Once for each account. Safe to run again: a key that is there stays.
# The keys go straight into the parameter store and are never printed. What it prints are hashes, for the database: run those lines as its admin.
set -euo pipefail
export AWS_PAGER=""
for caller in gatekeeper checker; do
  name=/1994-is-typing/$caller
  if ! aws ssm get-parameter --name "$name" --query Parameter.Name --output text > /dev/null 2>&1; then
    # Through a file that only this user can read, so the key stands in no list of running programs.
    file=$(mktemp)
    trap 'rm -f "$file"' EXIT
    printf '{"Name":"%s","Type":"SecureString","Value":"%s"}' "$name" "$(openssl rand -hex 32)" > "$file"
    aws ssm put-parameter --cli-input-json "file://$file" > /dev/null
    rm -f "$file"
  fi
  hash=$(aws ssm get-parameter --name "$name" --with-decryption --query Parameter.Value --output text | tr -d '\n' | openssl dgst -sha256 -r | cut -d' ' -f1)
  echo "insert into private.callers (name, key_hash) values ('$caller', '$hash') on conflict (name) do update set key_hash = excluded.key_hash;"
done

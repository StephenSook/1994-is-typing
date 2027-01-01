#!/usr/bin/env bash
# Puts everything that the picture of the machine needs into one folder. Usage: machine/build.sh FOLDER DOSBOX_ARCHIVE
# The archive is dosbox-staging-linux-x86_64-v0.83.1.tar.xz. The Dockerfile checks its hash.
set -euo pipefail
to=$1 dosbox=$2
cd "$(dirname "$0")/.."
# The programs that we may host (`mayHost` in the manifest) and whose whole way is tested in this machine.
programs=(sccv)

cargo zigbuild --release --locked -p runner --target x86_64-unknown-linux-musl
mkdir -p "$to/programs"
cp "${CARGO_TARGET_DIR:-target}/x86_64-unknown-linux-musl/release/runner" machine/Dockerfile machine/begin.sh "$to/"
cp "$dosbox" "$to/dosbox.tar.xz"
for id in "${programs[@]}"; do
  grep -q '"mayHost": true' "programs/$id/manifest.json"
  mkdir -p "$to/programs/$id"
  cp -R "programs/$id/manifest.json" "programs/$id/files" "$to/programs/$id/"
done
chmod 755 "$to/runner" "$to/begin.sh"

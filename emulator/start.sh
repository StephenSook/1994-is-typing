#!/bin/sh
# Start one old program: start.sh <program folder, read only> <work folder> <manifest settings, a=b a=b> <DOS line>...
# It refuses a folder with links or devices, works on a copy, and locks the emulator before the program runs.
set -eu
from=$1 work=$2 settings=$3
shift 3
[ "$(id -u)" != 0 ] || { echo "refused: this must not run as root" >&2; exit 3; }
[ -d "$from" ] && [ ! -L "$from" ] || { echo "refused: the program folder is not a normal folder" >&2; exit 3; }
odd=$(find "$from" ! -type f ! -type d -print | head -n 1)   # find looks at the link itself and never follows it
[ -z "$odd" ] || { echo "refused: not a normal file: ${odd#"$from"/}" >&2; exit 3; }
mkdir -p "$work"
cp -R "$from"/. "$work"
chmod -R u+w "$work"

lines=$#
for s in $settings; do set -- "$@" --set "$s"; done
# After the two mounts, and before the program: no more mounts and no changed settings.
set -- "$@" -c "mount c $work" -c "mount x /opt/x -ro" -c "c:" -c "config -securemode" -c "x:\\prncatch"
while [ "$lines" -gt 0 ]; do
  line=$1
  shift
  set -- "$@" -c "$line"
  lines=$((lines - 1))
done
export SDL_VIDEODRIVER=dummy
# An old program can hang for ever. LIMIT is the most seconds it may live.
exec timeout -k 2 "${LIMIT:-900}" dosbox --noprimaryconf --nolocalconf --conf /opt/machine.conf "$@"

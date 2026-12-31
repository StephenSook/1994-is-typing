#!/bin/sh
# Start one old program: start.sh <program folder, read only> <work folder> <manifest settings, a=b a=b, keyboard_layout=po:860> <DOS line>...
# It refuses a folder with links or devices, works on a copy, and locks the emulator before the program runs.
set -eu
from=$1 work=$2 settings=$3
shift 3
[ "$(id -u)" != 0 ] || { echo "refused: this must not run as root" >&2; exit 3; }
[ -d "$from" ] && [ ! -L "$from" ] || { echo "refused: the program folder is not a normal folder" >&2; exit 3; }
odd=$(find "$from" ! -type f ! -type d -print | head -n 1)   # find looks at the link itself and never follows it
[ -z "$odd" ] || { echo "refused: not a normal file: ${odd#"$from"/}" >&2; exit 3; }
# Only these settings, and only plain values. Any other one could open the emulator's own web address or name a folder to write in.
set -f
for s in $settings; do
  value=${s#*=}
  case $s in
    keyboard_layout=?*:???) case $value in *[!a-z0-9:]* | *:*[!0-9]*) false ;; esac ;;   # po:860 = the keys, and the letter table
    keyboard_layout=?*) case $value in *[!a-z0-9]*) false ;; esac ;;
    country=?* | cpu_cycles=?*) case $value in *[!0-9]* | ???????*) false ;; esac ;;
    machine=svga_s3 | machine=vgaonly | machine=ega | machine=cga | machine=hercules) ;;
    nosound=on | startup_verbosity=quiet) ;;
    *) false ;;
  esac || { echo "refused: this setting is not allowed: $s" >&2; exit 3; }
done
set +f
mkdir -p "$work"
cp -R "$from"/. "$work"
chmod -R u+w "$work"

lines=$#
for s in $settings; do
  case $s in keyboard_layout=*:*) s="${s%:*} ${s##*:}" ;; esac   # the emulator wants a space between the two
  set -- "$@" --set "$s"
done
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

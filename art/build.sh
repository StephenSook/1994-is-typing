#!/bin/sh
# Makes everything in apps/web/public/room/ from art/room.py. One render at a time.
# Needs Blender 5.3, ImageMagick, avifenc and cwebp. Takes about ten minutes on a laptop GPU.
#   sh art/build.sh          everything
#   sh art/build.sh pack     only pack again what is in the work folder
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
work=${WORK:-"$here/build/room"}
out="$here/apps/web/public/room"
blender=${BLENDER:-/opt/homebrew/bin/blender}
pack=${GLTF:-"pnpm dlx @gltf-transform/cli@4.5.1"}
mkdir -p "$work" "$out"

if [ "${1:-all}" != pack ]; then
  "$blender" -b -P "$here/art/room.py" -- places "$out/places.json"
  "$blender" -b -P "$here/art/room.py" -- stills "$work/stills" --samples 160
  "$blender" -b -P "$here/art/room.py" -- bits "$work/bits" --samples 160
  "$blender" -b -P "$here/art/room.py" -- bake "$work/bake" --size 2048 --samples 160
fi

for light in day night; do
  src="$work/stills/still-$light.png"
  for w in 2240 3360 4480; do
    case $w in 2240) q=76 ;; 3360) q=68 ;; *) q=58 ;; esac
    magick "$src" -filter Lanczos -resize "${w}x" -depth 8 "PNG24:$work/s.png"
    avifenc -s 3 -y 444 -q $q --cicp 1/13/6 "$work/s.png" "$out/room-$light-$w.avif" >/dev/null
    cwebp -quiet -m 6 -q $((q + 12)) -sharp_yuv "$work/s.png" -o "$out/room-$light-$w.webp"
  done
  # phones: the name paper, the cat, the monitor and the keys, 760 points wide from x 124, 870 high from y 0. It ends where the phone begins
  magick "$src" -crop 1520x1740+1048+360 +repage -filter Lanczos -resize 1080x -depth 8 "PNG24:$work/s.png"
  avifenc -s 3 -y 420 -q 62 --cicp 1/13/6 "$work/s.png" "$out/room-$light-phone.avif" >/dev/null
  cwebp -quiet -m 6 -q 78 -sharp_yuv "$work/s.png" -o "$out/room-$light-phone.webp"
done
# the light of the old screen alone. It is soft, so half the size is enough
magick "$work/stills/still-glow.png" -resize 2240x -depth 8 "PNG24:$work/s.png"
avifenc -s 3 -y 420 -q 55 --cicp 1/13/6 "$work/s.png" "$out/room-glow.avif" >/dev/null
cwebp -quiet -m 6 -q 72 "$work/s.png" -o "$out/room-glow.webp"
# for the room without 3D: papers on the spike, and the cut. Seen only where something changed
cwebp -quiet -m 6 -q 78 -sharp_yuv "$work/bits/room-bits.png" -o "$out/room-bits.webp"

$pack meshopt "$work/bake/room-plain.glb" "$work/bake/room.glb" --level medium
cp "$work/bake/room.glb" "$out/room.glb"
python3 "$here/art/measure.py"
ls -l "$out"

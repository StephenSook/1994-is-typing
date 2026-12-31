# Where the room comes from

Everything in the room is made by the scripts in this folder: every shape, every colour, every mark
of wear, every letter written by hand. There is no outside model, texture, photo or font in it.

- `room.py` builds the room, lights it and renders it. `things.py` has the objects, `cat.py` the cat,
  `mats.py` the materials, `ink.py` the hand-written letters (our own strokes), `shape.py` the tools.
- `view.py` is the camera. It also writes the places that the page uses.
- `bake.py` puts the light into textures and writes the model.
- `build.sh` runs all of it. `measure.py` reads the finished picture back for a test.

Made with Blender 5.3 (Cycles), ImageMagick, avifenc, cwebp and gltf-transform 4.5.1.

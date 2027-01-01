# Source for the two DOSBox files

GPL-2.0, see section 3 of [LICENSE.txt](LICENSE.txt). A worker loads the files separately. We gzip the Wasm as `pkg/wdosbox.wasm.pack`. The hashes below cover the original bytes after decompression.

| File | SHA-256 |
|---|---|
| wdosbox.js | `a0806cc99e0c66bc594e7efd78eb22d675af7ebb0a4de543697cbe5cd7440a2e` |
| wdosbox.wasm | `b33afba80de1a420c123086e5952d135de041f9e85d4444170e29d9249ec049c` |

## Where they came from

Both files match in [js-dos 8.5.4](https://registry.npmjs.org/js-dos/-/js-dos-8.5.4.tgz) under `dist/emulators` and [emulators 8.5.3](https://registry.npmjs.org/emulators/-/emulators-8.5.3.tgz) under `dist`.

1. At [js-dos 2ea409b41189c380df5a91640bdbec8cf1e100e3](https://github.com/caiiiycuk/js-dos/tree/2ea409b41189c380df5a91640bdbec8cf1e100e3), `package.json` pins emulators 8.5.3. Its `.github/workflows/build.yml` copies `node_modules/emulators/dist/*` into `public/emulators` before Vite builds the site.
2. The npm gitHead of [emulators v8.5.3](https://github.com/js-dos/emulators/tree/e6f4e5449a5b17ae3ea0fdccfd453c8d299e9ea5) is `e6f4e5449a5b17ae3ea0fdccfd453c8d299e9ea5`. Its `.github/workflows/build.js.yml` checks out submodules recursively and runs `yarn run gulp production`. Follow `gulpfile.ts/index.ts`, `wasm.ts` and `cmake.ts` to the Release build of `wdosbox` in `build/wasm`. Gulp copies both outputs to `dist`.
3. In `targets/dosbox.cmake`, `wdosbox` links `libdosbox`, `libdosbox-core` and `libzip` with Emscripten zlib. The CPU and DOS sources are the [js-dos/dosbox gitlink](https://github.com/js-dos/emulators/tree/e6f4e5449a5b17ae3ea0fdccfd453c8d299e9ea5/native/dosbox) at `e6f4e5449a5b17ae3ea0fdccfd453c8d299e9ea5:native/dosbox`. Resolve it with `git ls-tree HEAD native/dosbox` in that checkout. A tag tarball omits the contents. DOSBox-X is a separate target.

## What to collect and check

From the repo root run `scripts/dosbox-source --collect /tmp/wdosbox-source.tar.gz`. This writes a local candidate, checks the archived files against their SHA-256 list and prints the archive digest. Repeat with `scripts/dosbox-source --verify /tmp/wdosbox-source.tar.gz` and compare that digest with the one recorded at collection. Keep the following together.

- The full emulators tree and all recursive submodules at their recorded commits, including the DOSBox fork with its changes, licences, headers, native config, jsdos glue, SDL networking, bundled libzip 1.5 and the protocol interfaces. Include `src/dos/dosbox/cpp/worker-protocol.cpp` and `direct-debugger.cpp`.
- All build inputs including CMakeLists.txt, targets, the Asyncify list, Gulp and TypeScript sources, package metadata, lockfiles and workflow scripts. Keep the js-dos packaging tree and our `build.py` for the last copy and gzip step.
- Emscripten 5.0.2 runtime, JS library and system sources, including `tools/ports/zlib.py` and its replacement `zconf.h`. Include the zlib 1.3.1 source tarball checked against that port's SHA-512. Keep all copyright and licence files.
- `REVISIONS` with submodule commits, `SHA256SUMS` for regular files and `BINARY.sha256` for the expected build outputs.

Unpack in a clean directory. Run `sha256sum -c SHA256SUMS` there. With Node 22, Yarn, CMake, Ninja and emsdk 5.0.2 activated, reproduce the two files from the emulators directory using the target selected above.

```sh
emcmake cmake -S . -B build/wasm -GNinja -DCMAKE_BUILD_TYPE=Release -DDOSBOX_DEBUG=OFF
ninja -C build/wasm wdosbox
(cd build/wasm && sha256sum -c ../../../BINARY.sha256)
```

From our repo, `scripts/dosbox-source --check /path/to/emulators/build/wasm` checks the pair against the same pins as `python3 spikes/js-dos/build.py check`.

## Still open

The npm bytes match. The recursive fetch was blocked here. Record and review the resolved native commit, verify the archive, rebuild and investigate any differences. Check for any other linked source or installation inputs before distribution. No archive is hosted here. For section 3 equivalent access, provide the complete matching archive alongside the binaries and link it from the notices. An upstream tree link alone leaves that work open.

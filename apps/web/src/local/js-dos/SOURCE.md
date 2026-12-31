# js-dos 8.5.4

`pkg/wdosbox.js` and `pkg/wdosbox.wasm` are the DOSBox part of the npm package `js-dos` 8.5.4, byte for byte. `wdosbox.wasm` is packed with gzip as `pkg/wdosbox.wasm.pack`, and the page unpacks it. They are not changed and not joined into our own code: a worker loads them as their own files.

- Licence: GPL-2.0, in `LICENSE.txt` beside this file
- Package: https://registry.npmjs.org/js-dos/-/js-dos-8.5.4.tgz
- Source: https://github.com/caiiiycuk/emulators at tag `v8.5.3`, commit `e6f4e5449a5b17ae3ea0fdccfd453c8d299e9ea5`. js-dos 8.5.4 ships the files of `emulators` 8.5.3, and we compared them
- The folder is called `pkg` because our linter leaves such folders alone. Git ignores them too, so a new file there needs `git add -f`
- Checked by `python3 spikes/js-dos/build.py check`

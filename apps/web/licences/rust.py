#!/usr/bin/env python3
"""Writes rust.txt: the licences of the Rust packages inside our checker and the learner's rules, which the page brings as built files.

    cargo fetch && python3 apps/web/licences/rust.py

It takes each package that Cargo.lock names for `web` and `watch`, also the ones that only help to build them, from the folder of Cargo on this computer.
Every one of them may be used under the MIT licence, so that text is the one. The build of the page (apps/web/notices.ts) stops when Cargo.lock names another list."""
import pathlib
import re
import subprocess

REPO = pathlib.Path(__file__).resolve().parents[3]
CARGO = pathlib.Path.home() / '.cargo/registry/src'
OWN = re.compile(r'(LICENSE-MIT|LICENSE-UNICODE|COPYRIGHT|NOTICE)(\.\w+)?$', re.I)


def packages():
    lock = {}
    for part in (REPO / 'Cargo.lock').read_text().split('[[package]]')[1:]:
        one = dict(re.findall(r'^(name|version|source) = "(.*)"$', part, re.M))
        needs = re.search(r'^dependencies = \[(.*?)\]', part, re.M | re.S)
        lock.setdefault(one['name'], {})[one['version']] = ('source' in one, re.findall(r'"(.*?)"', needs[1]) if needs else [])
    seen, left = set(), ['web', 'watch']
    while left:
        name, *version = left.pop().split(' ')
        key = (name, version[0] if version else next(iter(lock[name])))
        if key not in seen:
            seen.add(key)
            left += lock[key[0]][key[1]][1]
    return sorted((n, v) for n, v in seen if lock[n][v][0])


def main():
    out = []
    for name, version in packages():
        folder = next(CARGO.glob(f'*/{name}-{version}'), None)
        texts = sorted(p for p in folder.iterdir() if OWN.match(p.name)) if folder else []
        if not any('MIT' in p.name.upper() for p in texts):
            raise SystemExit(f'{name} {version}: no MIT licence in the folder of Cargo')
        out.append((f'{name} {version}', '\n\n'.join(p.read_text().strip() for p in texts)))
    rust = pathlib.Path(subprocess.check_output(['rustc', '--print', 'sysroot'], text=True).strip())
    std = next(p for p in (rust / 'LICENSE-MIT', rust / 'share/doc/rust/LICENSE-MIT', rust / 'share/doc/rust/licenses/MIT.txt') if p.exists())
    out.append(('The Rust standard library', std.read_text().strip()))
    text = '\n'.join(f'==== {name}\n{words}\n' for name, words in out)
    (pathlib.Path(__file__).parent / 'rust.txt').write_text('\n'.join(line.rstrip() for line in text.replace('\r', '').split('\n')))
    print(len(out), 'packages')


main()

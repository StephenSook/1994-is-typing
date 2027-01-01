"""Builds this crate for the browser and packs it for apps/web/src/learn/rules.

    python3 crates/watch/pack.py          builds it
    python3 crates/watch/pack.py check    says whether the packed file still comes from this source
"""
import gzip, hashlib, json, os, pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
TO = ROOT / "apps/web/src/learn/rules"
MADE = ROOT / "crates/watch/pkg"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def crates():
    """This crate and every crate of ours that it is made of."""
    todo, seen = [ROOT / "crates/watch"], []
    while todo:
        c = todo.pop()
        if c in seen:
            continue
        seen.append(c)
        text = (c / "Cargo.toml").read_text().split("[dev-dependencies]")[0]
        todo += [(c / p).resolve() for p in re.findall(r'path = "(\.\./[^"]+)"', text)]
        todo += [ROOT / "packages/contract/rust"] if "contract.workspace" in text else []
    return seen


def source():
    files = [p for c in crates() for p in c.rglob("*") if p.suffix in (".rs", ".toml") and not {"tests", "pkg", "target"} & set(p.relative_to(c).parts)]
    files = {p.resolve() for p in files} | inside(files)
    return sha("".join(f"{sha(p.read_bytes())}  {p.relative_to(ROOT.resolve()).as_posix()}\n" for p in sorted(files)).encode())


def inside(files):
    """Every other file that the compiler puts into the code, like the lists of files of our programs. Those of a test are not."""
    code = {p: p.read_text().split("#[cfg(test)]")[0] for p in files}
    return {(p.parent / name).resolve() for p in files for name in re.findall(r'include_(?:str|bytes)!\(\s*"([^"]+)"', code[p])}


def build():
    home = os.path.expanduser("~")
    flags = f"--remap-path-prefix={ROOT}=. --remap-path-prefix={home}=home"
    subprocess.run(["rustup", "run", "stable", "wasm-pack", "build", "crates/watch", "--release", "--target", "web", "--out-dir", "pkg", "--no-opt", "--", "--locked"],
                   cwd=ROOT, check=True, env={**os.environ, "CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS": flags, "CARGO_PROFILE_RELEASE_OPT_LEVEL": "s"})
    raw = (MADE / "watch_bg.wasm").read_bytes()
    if home.encode() in raw:
        sys.exit("the rules still hold a path of this computer")
    TO.mkdir(parents=True, exist_ok=True)
    # Made by wasm-bindgen, so our style rules do not count for them.
    (TO / "watch.js").write_text("/* eslint-disable */\n" + (MADE / "watch.js").read_text())
    (TO / "watch.d.ts").write_text((MADE / "watch.d.ts").read_text().replace("/* eslint-disable */\n", ""))
    packed = gzip.compress(raw, 9, mtime=0)
    (TO / "watch_bg.wasm.pack").write_bytes(packed)
    (TO / "built-from.json").write_text(json.dumps({"source": source(), "wasm": sha(raw)}, indent=1) + "\n")
    print(len(raw), "bytes,", len(packed), "packed")


def check():
    built = json.loads((TO / "built-from.json").read_text())
    if built["wasm"] != sha(gzip.decompress((TO / "watch_bg.wasm.pack").read_bytes())):
        sys.exit("watch_bg.wasm.pack is not the one that was built")
    if built["source"] != source():
        sys.exit("the rules changed. Run: python3 crates/watch/pack.py")
    print("rules of /learn: clean")


if __name__ == "__main__":
    check() if sys.argv[1:] == ["check"] else build()

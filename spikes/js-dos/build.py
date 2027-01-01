"""Makes the files that apps/web/src/local ships. Run from anywhere in the repo.

build.py checker                      builds crates/web and copies it to local/checker, without paths of this computer
build.py engine <js-dos package>      copies js-dos 8.5.4's own files, unchanged, after their hashes match
build.py book <clean SCCV folder>     packs SCCV and its 22 invented customers into local/sccv/sccv.pack
build.py check                        do the shipped files still belong to this source? Exit 1 if not
"""
import gzip, hashlib, json, os, pathlib, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
LOCAL = ROOT / "apps/web/src/local"
ENGINE = {
    "wdosbox.js": "a0806cc99e0c66bc594e7efd78eb22d675af7ebb0a4de543697cbe5cd7440a2e",
    "wdosbox.wasm": "b33afba80de1a420c123086e5952d135de041f9e85d4444170e29d9249ec049c",
}
# SCCV starts these only for its charts. The form does not need them, and they would add 140 KB to the download.
CHARTS = {"BCRETCTR.EXE", "BCVGA.EXE", "CVTEABE.EXE", "CVTEABE.PCX"}
CRATES = ["packages/contract/rust", *(f"crates/{c}" for c in ("book", "check", "dbf", "fixed", "screen", "text", "web"))]


def pack(path, raw):
    """gzip that is the same every time. We unpack it in the page, so the download is small on every host."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(raw, 9, mtime=0))


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def source_sha():
    """One hash over every Rust file the checker is made of, and the lock file."""
    files = [ROOT / "Cargo.lock"]
    for c in CRATES:
        files += [p for p in (ROOT / c).rglob("*") if p.suffix in (".rs", ".toml") and not {"tests", "pkg", "target"} & set(p.relative_to(ROOT / c).parts)]
    return sha("".join(f"{sha(p.read_bytes())}  {p.relative_to(ROOT).as_posix()}\n" for p in sorted(files)).encode())


def checker():
    out = ROOT / "crates/web/pkg/practice"
    # Every visitor of the practice copy downloads this one, so it is built small and without the names of its functions. The check takes milliseconds either way.
    flags = f"--remap-path-prefix={ROOT}=. --remap-path-prefix={os.path.expanduser('~')}=home -Copt-level=z -Cstrip=symbols"
    subprocess.run(["rustup", "run", "stable", "wasm-pack", "build", "crates/web", "--release", "--target", "web", "--out-dir", "pkg/practice", "--no-opt", "--", "--locked"],
                   cwd=ROOT, check=True, env={**os.environ, "CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS": flags})
    raw = (out / "web_bg.wasm").read_bytes()
    if os.path.expanduser("~").encode() in raw:
        sys.exit("the checker still holds a path of this computer")
    to = LOCAL / "checker"
    to.mkdir(parents=True, exist_ok=True)
    # Made by wasm-bindgen, so our style rules do not count for them.
    (to / "web.js").write_text("/* eslint-disable */\n" + (out / "web.js").read_text())
    (to / "web.d.ts").write_text((out / "web.d.ts").read_text().replace("/* eslint-disable */\n", ""))
    pack(to / "web_bg.wasm.pack", raw)
    (to / "built-from.json").write_text(json.dumps({"source": source_sha(), "wasm": sha(raw)}, indent=1) + "\n")
    print("checker", len(raw), "bytes,", len(gzip.compress(raw, 9)), "packed")


def engine(package):
    base = pathlib.Path(package) / "dist/emulators"
    for name, want in ENGINE.items():
        raw = (base / name).read_bytes()
        if sha(raw) != want:
            sys.exit(f"{name} is not the one of js-dos 8.5.4")
        if name.endswith(".wasm"):
            pack(LOCAL / "js-dos/pkg" / f"{name}.pack", raw)
        else:
            (LOCAL / "js-dos/pkg" / name).write_bytes(raw)


def book(folder):
    files, body = [], b""
    for name in sorted(os.listdir(folder)):
        if name in CHARTS:
            continue
        raw = (pathlib.Path(folder) / name).read_bytes()
        files.append([name, len(raw), "program" if name.endswith(".EXE") else "book"])
        body += raw
    head = json.dumps({"program": "sccv", "files": files}, separators=(",", ":")).encode()
    pack(LOCAL / "sccv/sccv.pack", head + b"\n" + body)
    print(len(files), "files,", len(body), "bytes")


def check_book():
    base = ROOT / "programs/sccv"
    manifest = json.loads((base / "manifest.json").read_text())
    expected = {name: ("program", digest) for name, digest in manifest["fixedFiles"].items()}
    hashes = {path: digest for digest, path in (line.split("  ") for line in (base / "FILES.sha256").read_text().splitlines())}
    for name in manifest["bookFiles"]:
        expected[name] = ("book", hashes["book/" + name])

    head, body = gzip.decompress((LOCAL / "sccv/sccv.pack").read_bytes()).split(b"\n", 1)
    header = json.loads(head)
    if header["program"] != manifest["id"]:
        sys.exit("sccv.pack: wrong program")
    offset = 0
    for name, size, kind in header["files"]:
        if name not in expected:
            sys.exit(f"sccv.pack: unknown or repeated file {name}")
        if type(size) is not int or size < 0 or offset + size > len(body):
            sys.exit(f"sccv.pack: bad length for {name}")
        if expected.pop(name) != (kind, sha(body[offset:offset + size])):
            sys.exit(f"sccv.pack: wrong kind or contents for {name}")
        offset += size
    if expected:
        sys.exit("sccv.pack: missing " + ", ".join(expected))
    if offset != len(body):
        sys.exit("sccv.pack: trailing bytes")


def check():
    check_book()
    engine = {"wdosbox.js": (LOCAL / "js-dos/pkg/wdosbox.js").read_bytes(), "wdosbox.wasm": gzip.decompress((LOCAL / "js-dos/pkg/wdosbox.wasm.pack").read_bytes())}
    bad = [f"local/js-dos/{n} is not the file of js-dos 8.5.4" for n, want in ENGINE.items() if sha(engine[n]) != want]
    built = json.loads((LOCAL / "checker/built-from.json").read_text())
    if built["wasm"] != sha(gzip.decompress((LOCAL / "checker/web_bg.wasm.pack").read_bytes())):
        bad.append("local/checker/web_bg.wasm.pack is not the one that was built")
    if built["source"] != source_sha():
        bad.append("the checker's source changed. Run: python3 spikes/js-dos/build.py checker")
    print("\n".join(bad) or "practice files: clean")
    sys.exit(bool(bad))


if __name__ == "__main__":
    {"checker": checker, "engine": engine, "book": book, "check": check}[sys.argv[1]](*sys.argv[2:])

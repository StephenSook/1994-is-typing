"""A pack is old as soon as one file that stands inside it is another one. python3 -B spikes/js-dos/test_build.py"""
import importlib.util, pathlib, shutil, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
LISTS = sorted(p.relative_to(ROOT) for p in (ROOT / "programs").glob("*/files.json"))


def load(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def skip(folder, names):
    return [n for n in names if n in ("target", "pkg", "pkg-web", "pkg-node", "tests", "node_modules")]


bad = []
with tempfile.TemporaryDirectory() as tmp:
    copy = pathlib.Path(tmp).resolve()
    for folder in ("crates", "packages/contract/rust"):
        shutil.copytree(ROOT / folder, copy / folder, ignore=skip)
    for name in LISTS:
        (copy / name).parent.mkdir(parents=True)
        shutil.copy(ROOT / name, copy / name)
    shutil.copy(ROOT / "Cargo.lock", copy / "Cargo.lock")
    # The rules of /learn hold no list, because the checker does not stand in them. There it is their own source that counts.
    for path, says, parts in (("spikes/js-dos/build.py", "source_sha", LISTS), ("crates/watch/pack.py", "source", ["crates/finder/src/learn/saved.rs", "crates/text/Cargo.toml"])):
        tool = load(ROOT / path)
        here = getattr(tool, says)()
        tool.ROOT = copy
        if getattr(tool, says)() != here:
            bad.append(f"{path}: the copy is not the same")
        for name in parts:
            text = (copy / name).read_text()
            (copy / name).write_text(text + " ")
            if getattr(tool, says)() == here:
                bad.append(f"{path}: does not see a change of {name}")
            (copy / name).write_text(text)
if len(LISTS) != 5:
    bad.append(f"{len(LISTS)} lists and not five")
print("\n".join(bad) or "packs: each one sees a change of every part that it is asked about")
sys.exit(bool(bad))

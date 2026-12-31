# How to build and test

One repo, two languages in the core. TypeScript for the web and the Lambdas, Rust for everything that reads or types into an old program.

## Set up once

```bash
git clone https://github.com/StephenSook/1994-is-typing && cd 1994-is-typing
git config core.hooksPath .githooks
rustup target add wasm32-unknown-unknown
cargo install wasm-pack --version 0.15.2 --locked
pnpm install
make check
```

You need Node 24, pnpm 10, stable Rust, Python 3.11 or later, and Docker for the database and the emulator. On Windows, use WSL.

The backend builder creates `tests/sql/run.sh` for `make sql`.

## Commands

| Command | What it does |
|---|---|
| `make check` | Everything CI runs that needs no Docker. Run it before each commit |
| `make web` | Types, lint and unit tests of the TypeScript |
| `make rust` | Format, clippy and tests of the Rust |
| `make guards` | The checks on what we publish |
| `make spec` | The TLA+ model of the save rules |
| `make sql` | Database tests. Needs Docker |
| `pnpm --filter web dev` | The page, on your computer |
| `./scripts/plan ls` | Open rows. `claim`, `done`, `block` and `handoff` change one |

## Before you write code

1. Read your row in `PLAN.md`, then the same number in `docs/plan/TASKS.md`.
2. Claim the row.
3. If you use an AI coding tool, load the `aws-amplify` skill first (`aws agent-toolkit add-skill --skill-name aws-amplify`), and add one file to `docs/proof/skills/` with the date, the skill version, your row and the commit.
4. Write the test first. See it fail. Then write the code.

## Rules

- One logical change in each commit. Name the files you stage. Push after each commit.
- Commit messages carry no co-author or tool lines.
- One owner for each folder: the lanes table in `PLAN.md`.
- The contract is in `packages/contract/`. TypeScript and Rust read the same example files, so a change goes into both, and both of us say yes first.
- Text we publish: plain words, hyphens, straight quotes. `scripts/guards.py` checks it.
- Old programs run only inside the emulator, with no internet. Never run an .EXE from `programs/` on your computer.
- No key, token, password or private path in a file, a log or a commit.
- A test that is hard to pass stays hard. If it fails, say so in the row.

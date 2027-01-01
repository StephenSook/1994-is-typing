.PHONY: check web rust wasm guards spec sql

# Homebrew also ships a cargo, without the WebAssembly parts. Use the rustup one when it is there.
CARGO := $(shell command -v rustup >/dev/null 2>&1 && echo rustup run stable cargo || echo cargo)
check: guards web rust wasm

guards:
	python3 scripts/guards.py --selftest
	python3 scripts/guards.py
	python3 spikes/js-dos/build.py check
	python3 crates/watch/pack.py check
	python3 -B learn/test_fetch.py
	python3 -B learn/test_private.py
	python3 -B learn/test_share.py
	python3 -B learn/test_walk.py
	python3 -B scripts/test_deploy.py
	python3 -B scripts/test_dosbox_source.py

web:
	pnpm install --frozen-lockfile
	pnpm types
	pnpm lint
	pnpm test
	pnpm exec vitest run programs/_tools/contract.test.ts

rust:
	$(CARGO) fmt --all --check
	$(CARGO) clippy --workspace --all-targets --locked -- -D warnings
	$(CARGO) test --workspace --locked

wasm:
	$(CARGO) build -p text -p screen -p book -p dbf -p fixed --target wasm32-unknown-unknown --locked
	$(MAKE) wasm-packages

.PHONY: wasm-packages compare-2g
wasm-packages:
	test "$$(wasm-pack --version)" = 'wasm-pack 0.15.2'
	# Keep generated glue in pkg, the workspace's generated output directory.
	mkdir -p crates/web/pkg/web crates/web/pkg/node
	cd crates/web && (test -e pkg-web || ln -s pkg/web pkg-web) && (test -e pkg-node || ln -s pkg/node pkg-node)
	rustup run stable wasm-pack build crates/web --release --target web --out-dir pkg-web --no-opt -- --locked
	rustup run stable wasm-pack build crates/web --release --target nodejs --out-dir pkg-node --no-opt -- --locked

compare-2g:
	$(CARGO) build --locked -p web --example two_places
ifdef PLAYWRIGHT_PACKAGE
	pnpm exec node spikes/2g/run.mjs
else
	pnpm --package=playwright@1.66.1 dlx -c 'PLAYWRIGHT_PACKAGE="$$(dirname "$$(command -v playwright)")/../playwright" pnpm exec node spikes/2g/run.mjs'
endif

spec:
	./spec/check.sh

sql:
	@test -f tests/sql/run.sh || { echo "make sql needs tests/sql/run.sh from the backend builder" >&2; exit 1; }
	./tests/sql/run.sh

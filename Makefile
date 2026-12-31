.PHONY: check web rust wasm guards spec sql

# Homebrew also ships a cargo, without the WebAssembly parts. Use the rustup one when it is there.
CARGO := $(shell command -v rustup >/dev/null 2>&1 && echo rustup run stable cargo || echo cargo)
check: guards web rust wasm

guards:
	python3 scripts/guards.py --selftest
	python3 scripts/guards.py

web:
	pnpm install --frozen-lockfile
	pnpm types
	pnpm lint
	pnpm test

rust:
	$(CARGO) fmt --all --check
	$(CARGO) clippy --workspace --all-targets --locked -- -D warnings
	$(CARGO) test --workspace --locked

wasm:
	$(CARGO) build -p text -p screen -p book -p dbf -p fixed --target wasm32-unknown-unknown --locked

spec:
	./spec/check.sh

sql:
	./tests/sql/run.sh

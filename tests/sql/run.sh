#!/usr/bin/env bash
# The database tests. They need PostgreSQL 17 with pgTAP, and no Docker. See run.py.
exec python3 -B "$(dirname "$0")/run.py" "$@"

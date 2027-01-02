#!/usr/bin/env bash
# PostgreSQL 17 and pgTAP for a job. The key comes over https, and the package list that it signs is checked by apt.
set -euo pipefail
sudo install -d /usr/share/postgresql-common/pgdg
sudo curl -fsS --retry 3 -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt noble-pgdg main" | sudo tee /etc/apt/sources.list.d/pgdg.list
sudo apt-get -o Acquire::Retries=3 update -qq
sudo apt-get -o Acquire::Retries=3 install -yqq postgresql-17 postgresql-17-pgtap

#!/usr/bin/env bash
# Remet la base de référence depuis son pg_dump, sans Rails.
set -euo pipefail
cd "$(dirname "$0")/.." && . rails/env.sh
db=lnclass_ref
psql -qd postgres -c "DROP DATABASE IF EXISTS $db WITH (FORCE)" -c "CREATE DATABASE $db"
pg_restore -d "$db" --no-owner "$REF/$db.dump"
rm -rf "$REF/storage" && tar -xzf "$REF/$db.storage.tgz" -C "$REF"
echo "$db remise"

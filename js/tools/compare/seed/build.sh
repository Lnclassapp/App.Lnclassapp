#!/usr/bin/env bash
# Construit la base de référence : schéma du dépôt, graine, puis un pg_dump dans $REF (hors du dépôt). Environ une minute.
set -euo pipefail
cd "$(dirname "$0")/.." && here=$PWD
. rails/env.sh
db=${1:-lnclass_ref}
bash rails/copy.sh
psql -qd postgres -c "DROP DATABASE IF EXISTS $db WITH (FORCE)" -c "CREATE DATABASE $db"
rm -rf "$REF/storage" "$REF/rails/storage" && mkdir -p "$REF/storage" && ln -s "$REF/storage" "$REF/rails/storage"
cd "$REF/rails"
export DATABASE_URL=postgres://$PGUSER:$PGPASSWORD@$PGHOST:$PGPORT/$db
bundle exec ruby bin/rails runner 'ActiveRecord::Schema.verbose = false; load Rails.root.join("db/schema.rb"); load ARGV[0]' "$here/seed/seed.rb"
psql -qd "$db" -v ON_ERROR_STOP=1 -f "$here/seed/shadow.sql" -c 'VACUUM ANALYZE'
bundle exec ruby bin/rails runner "$here/rails/routes.rb" "$REF/routes.json"
pg_dump -Fc -f "$REF/$db.dump" "$db"
tar -czf "$REF/$db.storage.tgz" -C "$REF" storage
echo "$db prête : $REF/$db.dump"

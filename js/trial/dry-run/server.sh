#!/usr/bin/env bash
# Essai à blanc, sur le serveur : voir README.md, et n'y toucher qu'avec l'accord du porteur.
# Usage : bash server.sh <conteneur de la base> <conteneur de l'application>
set -euo pipefail
[ $# = 2 ] || { echo "Usage : bash server.sh <conteneur de la base> <conteneur de l'application>" >&2; exit 2; }
base=$1 app=$2
script=$(cd "$(dirname "$0")" && pwd)/dry-run.mjs
name=essai-a-blanc
say() { echo "[essai] $*" >&2; }
stop() { say "ARRÊT : $*"; exit 1; }
left() { docker ps --all --quiet --filter "name=$name"; docker network ls --quiet --filter "name=$name"; docker volume ls --quiet --filter "name=$name"; }

[ -f "$script" ] || stop "dry-run.mjs doit être à côté de ce script"
[ -z "$(left)" ] || stop "un essai précédent n'est pas détruit (docker ps --all, docker network ls)"

# Joué à toute sortie : succès, échec, Ctrl-C ou coupure de la connexion.
destroy() {
  docker rm --force --volumes "$name-node" "$name-base" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  [ -z "$(left)" ] || stop "la copie n'est PAS détruite, à finir à la main"
  say "copie détruite : plus aucun conteneur, réseau ni volume « $name »"
}
trap destroy EXIT

# Même version de PostgreSQL, sans port ni accès à Internet, données et journaux jamais écrits sur le disque.
image=$(docker inspect --format '{{.Config.Image}}' "$base")
docker network create --internal "$name" >/dev/null
docker run --detach --name "$name-base" --network "$name" --log-driver none --tmpfs /var/lib/postgresql:size=1g \
  --memory 1g --memory-swap 1g --env POSTGRES_HOST_AUTH_METHOD=trust --env POSTGRES_DB=essai_a_blanc "$image" >/dev/null
in_copy() { docker exec --interactive "$name-base" "$@"; }
for _ in $(seq 60); do in_copy pg_isready --quiet --host 127.0.0.1 && break; sleep 1; done
in_copy pg_isready --quiet --host 127.0.0.1 || stop "la base temporaire ne démarre pas"

# Lecture seule de la vraie base : 8 tables, sans index. Les messages sont cachés, car psql cite la ligne fautive.
say "copie des 8 tables utiles"
docker exec "$base" sh -c 'pg_dump --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --no-owner --no-privileges \
    --section=pre-data --section=data --table=users --table=sessions --table=totp_credentials --table=billing_activation_cards \
    --table=analytics_weekly_actives --table=study_room_sessions --table=study_room_participations --table=study_room_copies' 2>/dev/null |
  in_copy psql --username postgres --dbname essai_a_blanc --set ON_ERROR_STOP=1 --quiet >/dev/null 2>&1 || stop "la copie des tables a échoué"
in_copy psql --username postgres --dbname essai_a_blanc --quiet --command \
  "alter table users drop last_name, drop first_name, drop contact; alter table sessions drop ip_address" >/dev/null 2>&1 ||
  stop "les noms et les numéros n'ont pas pu être retirés de la copie"

# Rails lit ses trois clés de chiffrement sans pouvoir joindre une base. Elles passent d'un processus à l'autre : ni écran, ni fichier.
encryption() {
  docker exec --env DATABASE_URL=postgres://127.0.0.1:1/aucune "$app" bin/rails runner '
    c = ActiveRecord::Encryption.config
    keys = { primary_key: Array(c.primary_key), deterministic_key: c.deterministic_key, key_derivation_salt: c.key_derivation_salt }
    $stdout.write("LNCLASS_ENCRYPTION=", keys.to_json, "\n")' 2>/dev/null | grep '^LNCLASS_ENCRYPTION='
}

say "lecture des secrets ; seuls des nombres sortent"
docker run --rm --name "$name-node" --network "$name" --log-driver none --read-only --cap-drop ALL --user node --memory 512m --memory-swap 512m \
  --env "DATABASE_URL=postgres://postgres@$name-base/essai_a_blanc" --env-file <(encryption) \
  --volume "$script:/dry-run.mjs:ro" node:26-alpine node /dry-run.mjs

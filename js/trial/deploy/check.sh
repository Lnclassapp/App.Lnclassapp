#!/bin/sh
# Ce que Hostinger refuse, ou ce qui toucherait la production, vu avant la mise en ligne. Demande docker compose.
set -eu
cd "$(dirname "$0")"
export REVISION=0123456789abcdef0123456789abcdef01234567 TRIAL_PINS=0:0
stop() { echo "compose.yaml : $1" >&2; exit 1; }

size=$(wc -m < compose.yaml)
[ "$size" -le 8192 ] || stop "$size caractères, Hostinger en accepte 8192"
final=$(docker compose -f compose.yaml --env-file /dev/null config)
has() { printf '%s\n' "$final" | grep -Eq "$1"; }

has 'docker\.sock' && stop "le Docker du serveur est à la portée de l'essai"
has '^ +(ports|build|privileged|env_file):' && stop "port publié, construction par Hostinger, privilège ou .env entier"
has '^ +(image: lnclass-app|name: lnclass_default)' && stop "image ou réseau de la production"

# Chaque service, sans exception : enfermé, et derrière la production.
services=$(docker compose -f compose.yaml --env-file /dev/null config --services | wc -l)
for rule in 'read_only: true$' 'no-new-privileges:true$' 'ALL$' 'cpu_shares: 64$' 'mem_limit: '; do
  found=$(printf '%s\n' "$final" | grep -E "^ +(- )?$rule" | wc -l)
  [ "$found" -ge "$services" ] || stop "« $rule » dans $found services sur $services"
done
echo "compose.yaml : $size caractères sur 8192, $services services enfermés"

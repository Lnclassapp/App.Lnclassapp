#!/bin/sh
# Ce que Hostinger refuse, ou ce qui toucherait la production, vu avant la mise en ligne. Demande docker compose et node.
# Même liste que l'essai (js/trial/deploy/check.sh), mais lue service par service. sh deploy/check.sh
set -eu
cd "$(dirname "$0")"
export REVISION=0123456789abcdef0123456789abcdef01234567
stop() { echo "compose.yaml : $1" >&2; exit 1; }

size=$(wc -m < compose.yaml)
[ "$size" -le 8192 ] || stop "$size caractères, Hostinger en accepte 8192"

# Les deux sites : sans variable, staging ; avec les quatre de README.md, develop.
verify() { # projet, nom chez Caddy, adresse
  final=$(docker compose -f compose.yaml --env-file /dev/null config --format json) || stop "illisible par docker compose"
  printf '%s' "$final" | SIZE="$size" PROJECT="$1" ALIAS="$2" HOST="$3" node -e '
const { name, services, networks, volumes } = JSON.parse(require("node:fs").readFileSync(0, "utf8"))
const { PROJECT, ALIAS, HOST } = process.env
const problems = []
const must = (ok, text) => ok || problems.push(text)
const on = (service, network) => network in (service.networks ?? {})

must(name === PROJECT, "projet « " + PROJECT + " » attendu : " + name)
for (const [id, service] of Object.entries(services)) {
  const rule = (ok, text) => must(ok, id + " : " + text)
  rule(service.read_only === true, "read_only manque")
  rule(service.security_opt?.includes("no-new-privileges:true"), "no-new-privileges manque")
  rule(service.cap_drop?.includes("ALL") && !service.cap_add, "cap_drop ALL manque, ou un droit est rendu")
  rule(service.cpu_shares === 64, "cpu_shares 64 attendu : la production passe devant")
  rule(Number(service.mem_limit) > 0 && Number(service.mem_limit) <= 2 ** 31, "mem_limit absent, ou plus de 2 Go")
  rule(service.pids_limit > 0, "pids_limit manque")
  rule(service.logging?.options?.["max-size"] && service.logging.options["max-file"], "journal sans plafond")
  for (const key of ["ports", "build", "privileged", "env_file", "devices", "pid", "ipc"]) rule(!service[key], key + " interdit")
  rule(!service.network_mode || service.network_mode === "none", "réseau du serveur interdit")
  rule(!service.image.startsWith("lnclass-app"), "image de la production")
  for (const { type, source } of service.volumes ?? []) rule(type === "volume" && source, "dossier du serveur monté : " + source)
  rule(!on(service, "web") || id === "application", "seule « application » voit le réseau de la production")
}
must(Object.keys(services.db.networks).join() === "interne" && networks.interne.internal, "la base ne doit pas voir internet")
must(Object.keys(services.preparation.networks).join() === "interne", "preparation ne doit pas voir internet : elle affiche les accès")
must(services.application.networks.web?.aliases?.join() === ALIAS, "le nom « " + ALIAS + " » manque : Caddy ne trouverait rien")
const { APP_HOSTS, CANONICAL_HOST, VAPID_SUBJECT } = services.application.environment
must([APP_HOSTS, CANONICAL_HOST, VAPID_SUBJECT].join() === [HOST, HOST, "https://" + HOST].join(), "adresse « " + HOST + " » attendue partout")
for (const [id, network] of Object.entries(networks))
  must(id === "web" ? network.external && network.name === "lnclass_web" : !network.external, "réseau « " + id + " » mal rattaché")
for (const [id, volume] of Object.entries(volumes)) must(!volume.external && volume.name === PROJECT + "_" + id, "volume hors du projet : " + id)

for (const problem of problems) console.error("compose.yaml : " + problem)
if (problems.length > 0) process.exit(1)
console.log("compose.yaml, " + HOST + " : " + process.env.SIZE + " caractères sur 8192, " + Object.keys(services).length + " services enfermés")
'
}

verify lnclass-js staging-app staging.lnclass.com
export PROJET=lnclass-js-develop NOM=Develop SITE=develop.lnclass.com WEB_ALIAS=develop-app
verify lnclass-js-develop develop-app develop.lnclass.com

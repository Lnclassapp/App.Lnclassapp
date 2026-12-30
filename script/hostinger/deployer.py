# Deploys the Lnclass environments on the Hostinger VPS (ADR-0140). Prints names and statuses only, never a value.
# Usage: python3 -I script/hostinger/deployer.py deploy/hostinger/compose.yaml <sha>          production ("lnclass")
#        python3 -I script/hostinger/deployer.py test deploy/hostinger/test.yaml develop <sha>
#        python3 -I script/hostinger/deployer.py construction deploy/hostinger/construction.yaml <sha> lnclass-app [lnclass-node]
#        --dry-run on any of them: prints the variable names, sends nothing.
# Where the variables come from, first found wins:
#   1. the session's environment, for the secrets: LNCLASS_RAILS_MASTER_KEY, LNCLASS_CLAUDE_AGENTAI_SECRET,
#      GH_DEPLOY_TOKEN (variables of the Claude Code environment, set by the owner, or secrets of the GitHub
#      Environments, .github/workflows/deploiement.yml), plus HOSTINGER_API_TOKEN (the Hostinger API token, sent as a Bearer header when set);
#   2. the .env the project already has on the VPS (read back through the Hostinger API): a redeploy keeps it.
#      A project that is not on the VPS yet is refused: its .env is created by hand, never guessed.
# SERVED_BY (rails or node, else what the .env says, else rails): who serves the production and runs its scheduled
# tasks. The same command goes to node and back, one setting at a time (to_node and to_rails below).
# RAILS_REPLICAS (0 stops Rails, 1 starts it, else unchanged): only while Node serves the production; going back to
# Rails starts it first (docs/guide/retour-arriere.md §8).
# A deployment that fails ends red, with somebody serving: recover decides from what the server last applied, not from
# what was asked. It ends with the previous Node or with Rails, in its previous version or in the new one.
# <sha>: a full commit of origin/main (production) or origin/Develop. The one-off construction project
# is deleted from the VPS once its container has finished.
import base64, http.client, json, os, re, signal, subprocess, sys, time, urllib.request, urllib.error

VM = 2172236
API = f"https://developers.hostinger.com/api/vps/v1/virtual-machines/{VM}"
TEST_HOST = "srv2172236.hstgr.cloud"

ENVIRONMENTS = {
    "production": {"project": "lnclass", "branch": "main"},
    "develop": {"project": "lnclass-develop", "branch": "Develop",
                "alias": "develop-app", "sites": ["develop.lnclass.com", "app-develop.lnclass.com"]},
}
# Secrets the owner keeps in the Claude Code environment (2026-11-17) and in the GitHub Environments.
SESSION_SECRETS = {"RAILS_MASTER_KEY": "LNCLASS_RAILS_MASTER_KEY", "MASTER_KEY": "LNCLASS_RAILS_MASTER_KEY",
                   "CLAUDE_AGENTAI_SECRET": "LNCLASS_CLAUDE_AGENTAI_SECRET"}

# What js/apps/lnclass/src/server/config.ts requires, under names Rails does not read: a wrong value cannot reach Rails.
NODE_SECRETS = ("NODE_SECRET_KEY_BASE", "NODE_PRIMARY_KEY", "NODE_DETERMINISTIC_KEY", "NODE_KEY_DERIVATION_SALT")
SESSION_SECRETS_NODE = {name: "LNCLASS_" + name for name in NODE_SECRETS}
# The images construction.yaml builds that an older revision does not have.
DOCKERFILES = {"lnclass-node": "js/apps/lnclass/Dockerfile"}
# Sending facts to HQ, the team's application on the same VPS: its address, and the volume where it keeps their secret.
HQ_OPEN = {"HQ_URL": "https://lnclasshq.com", "HQ_VOLUME": "lnclass-hq_passage", "HQ_EXTERNAL": "true"}
# A Node without this file does not start with HQ_URL alone.
HQ_READER = "js/apps/lnclass/src/server/hq-config.ts"
# What a running Node was started with.
NODE_OWN = (*NODE_SECRETS, *HQ_OPEN, "NODE_REVISION", "NODE_JOBS")

SERVING = {
    "rails": {"SERVED_BY": "rails", "RAILS_JOBS": "on", "NODE_JOBS": "0", "NODE_REPLICAS": "0", "COMPOSE_PROFILES": ""},
    "node": {"SERVED_BY": "node", "RAILS_JOBS": "off", "NODE_JOBS": "1", "NODE_REPLICAS": "1", "COMPOSE_PROFILES": "node"},
}
# In this order, each sent once the one before is done: scheduled tasks stop on one side before they start on the other.
TO_NODE = (("NODE_REPLICAS", "COMPOSE_PROFILES"), ("SERVED_BY",), ("RAILS_JOBS",), ("NODE_JOBS",))


def hostinger(path, payload=None, method="GET", missing_ok=False):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"content-type": "application/json", "User-Agent": "curl/8.5.0"}
    # In a Claude Code session the proxy adds the token; in GitHub Actions it is the secret of the Environment.
    if os.environ.get("HOSTINGER_API_TOKEN"):
        headers["Authorization"] = "Bearer " + os.environ["HOSTINGER_API_TOKEN"]
    req = urllib.request.Request(API + path, data, headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.load(r)
    except urllib.error.HTTPError as error:
        if missing_ok and error.code == 404:
            return None
        # Only the message: the body of a refused request could echo the .env sent.
        try:
            body = json.load(error)
        except ValueError:
            body = {}
        sys.exit(f"Hostinger {method} {path}: {error.code} {body.get('message', '')}")
    except (OSError, ValueError, http.client.HTTPException) as error:
        sys.exit(f"Hostinger {method} {path}: injoignable ou illisible ({type(error).__name__})")


# Compose's .env: single quotes are literal; double quotes interpolate ${...}, so a value holding both ' and $ is
# refused rather than silently changed.
def quote(value):
    if any(c in value for c in "\n\r\0"):
        sys.exit("valeur sur plusieurs lignes ou avec un caractère nul refusée")
    if "'" not in value:
        return "'" + value + "'"
    if "$" in value:
        sys.exit("valeur avec à la fois ' et $ refusée")
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def unquote(value):
    if len(value) >= 2 and value[0] == value[-1] == "'":
        return value[1:-1]
    if len(value) >= 2 and value[0] == value[-1] == '"':
        return re.sub(r'\\(["\\])', r"\1", value[1:-1])
    return value


# The .env and the compose file a project has on the VPS, or None when the project is not there.
def vps_project(project):
    found = hostinger(f"/docker/{project}", missing_ok=True)
    # An absent project answers 200 with an empty compose file and no environment.
    if found is None or (isinstance(found, dict) and not found.get("content") and found.get("environment") is None):
        return None
    if not isinstance(found, dict) or not isinstance(found.get("environment"), str):
        sys.exit(f"Hostinger : .env du projet {project} illisible, rien envoyé")
    return parse_env(found["environment"]), found.get("content")


def vps_env(project):
    found = vps_project(project)
    return None if found is None else found[0]


# Blank lines and comments (# …) are not variables, whatever they contain.
def parse_env(text):
    lines = (line.strip() for line in text.splitlines())
    pairs = (line.split("=", 1) for line in lines if line and not line.startswith("#") and "=" in line)
    return {key.strip(): unquote(value.strip()) for key, value in pairs}


# GitHub tokens: fine-grained (github_pat_), personal (ghp_), server (ghs_), OAuth (gho_), user (ghu_), refresh (ghr_);
# and credentials inside URLs (postgres://user:pass@).
MASK = re.compile(r"\w+://[^:/\s]+:[^@\s]+@|github_pat_\S+|gh[psourh]_\S+")


def mask(line):
    return MASK.sub("[masqué]", line)


def overlay_session_secrets(env, names):
    for name, variable in names.items():
        if os.environ.get(variable):
            env[name] = os.environ[variable]


# Only a full commit already on the environment's branch: a branch name would reuse a stale image tag.
def checked_revision(sha, branch):
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        sys.exit(f"révision : le SHA complet (40 caractères) d'un commit de {branch} est attendu")
    subprocess.run(["git", "fetch", "-q", "origin", branch], check=True)
    if subprocess.run(["git", "merge-base", "--is-ancestor", sha, "FETCH_HEAD"]).returncode != 0:
        sys.exit(f"révision absente de origin/{branch} : rien envoyé")
    return sha


def main():
    if sys.argv[1] == "construction":
        return construction(sys.argv[2], sys.argv[3], [name for name in sys.argv[4:] if name != "--dry-run"])
    if sys.argv[1] == "test":
        return deploy_test(sys.argv[2], sys.argv[3], sys.argv[4])
    return deploy_production(sys.argv[1], sys.argv[2])


def in_revision(sha, path):
    return subprocess.run(["git", "cat-file", "-e", f"{sha}:{path}"], stderr=subprocess.DEVNULL).returncode == 0


# Builds the named images on the VPS. An older revision has no Node: its Rails can still be served again.
def construction(compose_path, sha, images):
    branches = [e["branch"] for e in ENVIRONMENTS.values()]
    on_branch = lambda b: (subprocess.run(["git", "fetch", "-q", "origin", b]).returncode == 0 and
                           subprocess.run(["git", "merge-base", "--is-ancestor", sha, "FETCH_HEAD"]).returncode == 0)
    if not re.fullmatch(r"[0-9a-f]{40}", sha) or not any(on_branch(b) for b in branches):
        sys.exit(f"révision : SHA complet d'un commit de {', '.join(branches)} attendu")
    token = os.environ.get("GH_DEPLOY_TOKEN")
    if not token:
        sys.exit("GH_DEPLOY_TOKEN absent de l'environnement : rien construit")
    built = [name for name in images if name not in DOCKERFILES or in_revision(sha, DOCKERFILES[name])]
    for name in images:
        if name not in built:
            print(f"::notice::révision antérieure à {name} : pas construite")
    if not built:
        sys.exit("aucune image à construire : rien construit")
    env = {"APP_REVISION": sha, "GH_DEPLOY_TOKEN": token, "IMAGES": " ".join(built)}
    if "--dry-run" in sys.argv:
        return print("variables:", ", ".join(sorted(env)), "— images:", env["IMAGES"])
    # A cancelled run ends with SIGTERM: run_once still has to delete its project, which holds the GitHub token.
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    run_once("lnclass-construction", compose_path, env, "CONSTRUCTION OK", "CONSTRUCTION ECHEC", 3600)


def deploy_production(compose_path, sha):
    revision = checked_revision(sha, "main")
    before, content = existing_project("lnclass")
    env = dict(before)
    overlay_session_secrets(env, SESSION_SECRETS)
    # BUCKET_* (the old bucket, ADR-0140) stay as they are in the .env on the VPS.
    env["APP_REVISION"] = revision
    env["APP_REPLICAS"] = os.environ.get("APP_REPLICAS") or env.get("APP_REPLICAS") or "1"
    env["SITE_ADDRESSES"] = os.environ.get("SITE_ADDRESSES") or env.get("SITE_ADDRESSES") or "lnclass.com, www.lnclass.com"
    sites = [h.strip() for h in env["SITE_ADDRESSES"].split(",") if h.strip()]
    # The server's own name is only allowed while a test serves it (it is behind the Cloudflare-only firewall).
    hosts = [h for h in env.get("APP_HOSTS", "").split(",") if h and h != TEST_HOST]
    env["APP_HOSTS"] = ",".join(hosts + ([TEST_HOST] if TEST_HOST in sites else []))
    # Only full comment lines are left out; {$…} are read by Caddy.
    caddyfile = without_comments(open(os.path.join(os.path.dirname(compose_path), "Caddyfile")).read())
    env["CADDYFILE"] = base64.b64encode(caddyfile.encode()).decode()
    serve_production(compose_path, env, sites, before, content)


# before and content: the .env and the compose file as they are on the VPS.
def serve_production(compose_path, env, sites, before, content):
    target = os.environ.get("SERVED_BY") or env.get("SERVED_BY") or "rails"
    if target not in SERVING:
        sys.exit(f"SERVED_BY={target} : rails ou node attendu")
    # Going back to Rails keeps the keys of the Node that serves until then.
    if target == "node":
        overlay_session_secrets(env, SESSION_SECRETS_NODE)
    set_hq(env, target, before)
    production = Production(compose_path, env, sites, before, content)
    stop_rails = rails_to_stop(production, target)
    print(f"production à servir par {target}" + (", Rails arrêté" if stop_rails else ""))
    try:
        if target == "node":
            to_node(production, stop_rails)
        else:
            to_rails(production, before.get("APP_REVISION") or env["APP_REVISION"])
    except SystemExit as failure:
        # Nothing sent, or nobody meant to serve: nothing to put back.
        if not production.sent or production.maintenance or "--dry-run" in sys.argv:
            raise
        ended = production.with_jobs(recover(production, target, before, content, failure))
        still_open = os.environ.get("HQ") == "0" and production.applied.get("HQ_URL")
        sys.exit(f"{ended} — envoi vers HQ toujours ouvert, relancer avec hq = coupé" if still_open else ended)
    if target == "node" and production.rails_stopped and not stop_rails:
        production.need("rails", production.revision, "Node sert toujours, Rails n'a pas redémarré")
    # Node is gone: this Rails is alone, its last restart is waited for.
    if target == "rails" and before.get("SERVED_BY") == "node":
        production.need("rails", production.revision, "il a l'adresse, Node est arrêté, personne ne sert")
    print(f"production servie par {target} en {production.elapsed()} s")


# Off until asked for (HQ=1), then kept by the deployments that follow, until HQ=0 or a return to Rails: stopping Node
# must not depend on a volume of HQ. Off, the names leave the .env: Node must not be started again for an empty value.
def set_hq(env, target, before):
    wanted = os.environ.get("HQ") or ""
    if wanted not in ("", "0", "1"):
        sys.exit(f"HQ={wanted} : 0 (coupé) ou 1 (ouvert) attendu")
    refused = "envoi vers HQ refusé, rien envoyé — "
    if wanted == "1" and target != "node":
        sys.exit(refused + "c'est Node qui envoie, et Rails servirait")
    # Kept only from a Node that serves: a first switch that failed leaves its settings in the .env.
    kept = target == before.get("SERVED_BY") == "node" and bool(env.get("HQ_URL"))
    is_open = wanted == "1" or (not wanted and kept)
    # to_node first sends the new settings with the Node that serves now.
    revisions = (env["APP_REVISION"], before.get("NODE_REVISION") if target == "node" else None)
    if is_open and not all(in_revision(revision, HQ_READER) for revision in revisions if revision):
        if wanted:
            sys.exit(refused + "la version à déployer et celle qui sert doivent savoir lire le secret : déployer d'abord")
        print("::notice::envoi vers HQ coupé : cette version ne sait pas lire le secret")
        is_open = False
    for name, value in HQ_OPEN.items():
        env.pop(name, None)
        if is_open:
            env[name] = value
    print("envoi vers HQ demandé : " + ("ouvert" if is_open else "coupé"))


LOGS = "(script/hostinger/journaux.py lnclass)"


# The .env as last sent, the one last applied, and what the containers say of themselves.
class Production:
    def __init__(self, compose_path, env, sites, before, content):
        self.compose_path, self.env, self.sites, self.started = compose_path, env, sites, time.monotonic()
        self.revision, self.maintenance = env["APP_REVISION"], env["APP_REPLICAS"] == "0"
        # What was never set is Rails, alone.
        env.update({name: env.get(name, default) for name, default in SERVING["rails"].items()})
        self.rails_stopped = env.get("RAILS_REPLICAS") == "0"
        # content: a compose file sent instead of the repository's.
        self.sent, self.content = False, None
        # Before the first send, the .env of the VPS is all there is.
        self.applied, self.applied_content = {**SERVING["rails"], **before}, content or None
        # The sends reported as failed since then: the server may have applied a part of each.
        self.unsure, self.answered = [], True
        self.rails_seen_healthy = set()
        # Known only from what this deployment sent: the .env may say more than the server applied.
        self.node_has_tasks = True

    def elapsed(self):
        return f"{time.monotonic() - self.started:.0f}"

    def has(self, state):
        return all(self.env[name] == value for name, value in state.items())

    def push(self, **changes):
        self.env.update(changes)
        # Maintenance (APP_REPLICAS=0): nothing writes to the base, Node neither.
        sent = {**self.env, "NODE_REPLICAS": "0"} if self.maintenance else dict(self.env)
        self.sent = True
        to_node = sent["COMPOSE_PROFILES"] == "node"
        self.node_has_tasks = self.node_has_tasks or (to_node and sent["NODE_JOBS"] != "0")
        # Without its profile, Node keeps running with what it had.
        kept = {} if to_node else {name: self.applied[name] for name in NODE_OWN if name in self.applied}
        self.unsure.append({**sent, **kept})
        check_and_send("lnclass", self.compose_path, sent, self.sites, self.content)
        if to_node and sent["NODE_JOBS"] == "0":
            self.node_has_tasks = False
        # Sent without Node: what a failed send may have given it before is still not known.
        self.unsure = [] if to_node else [{**sent, **kept, "NODE_JOBS": state["NODE_JOBS"]} for state in self.unsure[:-1]]
        self.applied, self.applied_content = {**sent, **kept}, self.content
        rails = "arrêté" if sent.get("RAILS_REPLICAS") == "0" else f"tâches {sent['RAILS_JOBS']}"
        print(f"{sent['SERVED_BY']} sert, rails {rails}, node tâches {sent['NODE_JOBS']} : {self.elapsed()} s")

    # A deployment that fails without stopping the switch: the caller says what comes instead.
    def try_push(self, **changes):
        try:
            self.push(**changes)
            return True
        except SystemExit as failure:
            print(failure)
            return False

    # Leaving Node never depends on what only Node needs (its image, its role, its keys).
    def push_even_without_node(self, **changes):
        if not self.try_push(**changes):
            self.push(**changes, COMPOSE_PROFILES="")

    # Nothing to wait for in maintenance, nor in a dry run, which shows the whole way.
    def healthy(self, side, revision=None, timeout=0):
        if self.maintenance or "--dry-run" in sys.argv:
            return True
        found = wait_until(lambda: self.sees(healthy, side, revision), timeout)
        if found and side == "rails":
            self.rails_seen_healthy.add(revision)
        return found

    # A question without an answer, or with an unreadable one, is asked again until the timeout.
    def sees(self, state, *asked):
        try:
            found, self.answered = state(hostinger("/docker/lnclass/containers"), *asked), True
            return found
        except (SystemExit, AttributeError, TypeError) as failure:
            print(failure)
            self.answered = False
            return False

    # Rails has the address: whether it answers is asked, never supposed. It may have just restarted.
    def rails_kept(self):
        if self.healthy("rails", timeout=180):
            return "Rails sert toujours"
        if not self.answered:
            return f"Rails a l'adresse, sa santé est inconnue : Hostinger ne répond pas {LOGS}"
        return f"personne ne sert : Rails a l'adresse mais n'est pas sain {LOGS}"

    # The end of a failed deployment also says when nobody runs the scheduled tasks, or when it is not sure: a side has
    # them for certain only if the last applied send and every failed one after it say so.
    def with_jobs(self, message):
        states = [self.applied, *self.unsure]
        rails = [state["RAILS_JOBS"] == "on" and state.get("RAILS_REPLICAS") != "0" for state in states]
        node = [state["NODE_JOBS"] != "0" for state in states]
        there = self.sees(present, "node")
        if all(rails) or (all(node) and there) or re.search("sans tâches programmées|programmées à vérifier", message):
            return message
        maybe = any(rails) or (any(node) and (there or not self.answered))
        again = "" if "relancer" in message or "personne ne sert" in message else f", relancer avec SERVED_BY={self.applied['SERVED_BY']}"
        return f"{message}, {'tâches programmées à vérifier' if maybe else 'sans tâches programmées'}{again}"

    def need(self, side, revision, consequence, timeout=420):
        if not self.healthy(side, revision, timeout):
            sys.exit(f"{side} refusé, son conteneur n'est pas sain : {consequence} (script/hostinger/journaux.py lnclass)")


# Whether Rails is to be stopped at the end, by RAILS_REPLICAS or because it already is. Nothing is sent yet.
def rails_to_stop(production, target):
    wanted, env = os.environ.get("RAILS_REPLICAS") or "", production.env
    if wanted not in ("", "0", "1"):
        sys.exit(f"RAILS_REPLICAS={wanted} : 0 (arrêté) ou 1 (allumé) attendu")
    # NODE_REPLICAS aside: the maintenance sets it to 0.
    served = production.has({**SERVING["node"], "NODE_REPLICAS": env["NODE_REPLICAS"]})
    if wanted != "0":
        return target == "node" and served and production.rails_stopped and not wanted
    refused = "arrêt de Rails refusé, rien envoyé — "
    if target != "node":
        sys.exit(refused + "Rails sert la production : l'arrêter la couperait")
    if not served:
        sys.exit(refused + "la bascule vers Node n'est pas finie : la finir et la vérifier, puis relancer")
    if production.maintenance:
        sys.exit(refused + "maintenance en cours (APP_REPLICAS=0) : en sortir d'abord")
    if not production.healthy("node", env.get("NODE_REVISION") or "absente", timeout=60):
        sys.exit(refused + "Node n'est pas sain (script/hostinger/journaux.py lnclass)")
    return True


def to_node(production, stop_rails):
    env, revision = production.env, production.revision
    missing = [name for name in NODE_SECRETS if not env.get(name)]
    if missing:
        sys.exit(f"node refusé, rien envoyé — variables absentes : {', '.join(missing)}")
    if not in_revision(revision, DOCKERFILES["lnclass-node"]):
        sys.exit("node refusé, rien envoyé — cette révision est antérieure à l'image lnclass-node")
    # Rails stays stopped only if it already was; anything else starts it, and it stops last.
    env["RAILS_REPLICAS"] = "0" if stop_rails and production.rails_stopped else ""
    rails_runs, old, served = not env["RAILS_REPLICAS"], env.get("NODE_REVISION"), env["SERVED_BY"] == "node"
    # The base first, for a new revision or after a maintenance: Node keeps its version, and is not touched by a failure
    # unless its keys or its section of compose.yaml change too.
    idle = env["NODE_REPLICAS"] == "0"
    # An interrupted switch: the server may not have applied what the .env says, so it is said again first.
    applied = any(production.has(state) for state in SERVING.values())
    if env["SERVED_BY"] == "node" and old and (old != revision or idle) and not production.maintenance:
        applied = True
        production.push()
        if rails_runs:
            production.need("rails", revision, "Node n'a pas démarré" if idle else
                            "Node garde l'adresse, dans sa version précédente")
    env["NODE_REVISION"] = revision
    sent = not applied
    if sent:
        production.push()
    for names in TO_NODE:
        change = {name: SERVING["node"][name] for name in names}
        if production.has(change):
            continue
        if "SERVED_BY" in change:
            # Rails healthy: the base is migrated.
            for side in ("rails", "node") if rails_runs else ("node",):
                production.need(side, revision, "l'aiguillage n'a pas bougé")
        production.push(**change)
        sent = True
    if not sent:
        production.push()
    if not production.healthy("node", revision, timeout=300):
        sys.exit("node refusé, son conteneur n'est pas sain (script/hostinger/journaux.py lnclass)")
    if stop_rails and rails_runs:
        production.push(RAILS_REPLICAS="0")
        production.need("node", revision, "Rails venait de s'arrêter")


# A failed deployment can leave no Node: « docker compose up » removes the old container, then runs avant-node and
# node-role, then only starts the new one. Where Caddy sends the visitors is what was applied, not what was asked.
# Returns how it ends.
def recover(production, target, before, content, failure):
    wanted, served = production.env["SERVED_BY"], before.get("SERVED_BY") == "node"
    if wanted == production.applied["SERVED_BY"] == "rails":
        return put_keys_back(production, failure)
    # A return to Rails that stops with Node serving changes nothing of it.
    if target == "rails" and wanted == "node" and production.healthy("node", timeout=60):
        return f"{failure} — Node sert toujours"
    print(f"{failure} — retour à ce qui servait")
    # The scheduled tasks stay where this deployment left them: on one side at most.
    kept = {name: production.env[name] for name in ("APP_REPLICAS", "RAILS_JOBS", "NODE_JOBS")}
    # Each one is what is sent: a .env, its compose file and the sites to check in it.
    current = (with_node_applied(production, production.env), production.content, production.sites)
    previous = ({**SERVING["rails"], "APP_REVISION": production.revision, "RAILS_REPLICAS": "", **before, **kept}, content or None, [])
    deployed = ({**current[0], "APP_REVISION": production.revision}, *current[1:])
    # The Rails that was taking the address, or that had it, goes first; otherwise Node, then the Rails beside it.
    back_to_rails = wanted == "rails" or not served
    # Without Node before, the previous .env would leave the address to a Node with no replica.
    rails = (*([current] if back_to_rails else []), *([previous] if served else []), deployed)
    ways = [lambda: serve_with_node(production, previous, failure), lambda: serve_with_rails(production, rails, failure)]
    for way in reversed(ways) if back_to_rails else ways:
        ended = way()
        if ended:
            return ended
    route = production.applied["SERVED_BY"]
    if production.healthy(route):
        return f"{failure} — {route.capitalize()} sert toujours {LOGS}"
    if production.healthy("rails"):
        return f"{failure} — personne ne sert : Rails est sain mais n'a pas reçu l'adresse, relancer avec SERVED_BY=rails {LOGS}"
    return f"{failure} — personne ne sert : ni Node ni Rails n'est sain {LOGS}"


# The keys and the revision that Node last started with: those of a failed send may be the reason of the failure.
def with_node_applied(production, env):
    applied = production.applied
    given = (*NODE_SECRETS, *HQ_OPEN)
    keys = {name: applied[name] for name in given if name in applied}
    revision = applied.get("NODE_REVISION") or env.get("NODE_REVISION")
    return {**{name: value for name, value in env.items() if name not in given}, **keys,
            **({"NODE_REVISION": revision} if revision else {})}


# Rails has the address and Node never had it: a wrong key must not replace the right one in the .env. Rails is sent as it
# runs, in the new version if the failed send had already started it.
def put_keys_back(production, failure):
    env, applied = production.env, production.applied
    if all(env.get(name) == applied.get(name) for name in NODE_SECRETS):
        return f"{failure} — {production.rails_kept()}"
    if applied.get("APP_REVISION") == production.revision or \
            not wait_until(lambda: production.sees(present, "rails", production.revision), 30):
        # NODE_REPLICAS as asked: the next deployment of Rails removes what the switch left of Node.
        env = {**applied, **{name: env[name] for name in ("NODE_REPLICAS", "NODE_REVISION") if name in env}}
        production.content, production.sites = production.applied_content, []
    production.env = with_node_applied(production, env)
    if production.try_push(COMPOSE_PROFILES="") or production.try_push():
        return f"{failure} — clés précédentes de Node remises, {production.rails_kept()}"
    return f"{failure} — les clés précédentes de Node n'ont pas été remises : les corriger avant de relancer ; {production.rails_kept()}"


# Everything the previous Node was started with comes back: revisions, keys, compose file.
def serve_with_node(production, previous, failure):
    env, content, sites = previous
    # Leaving the maintenance beside a Rails that has not migrated the base yet: Rails first.
    unready = env["NODE_REPLICAS"] == "0" and env["RAILS_REPLICAS"] != "0"
    if env["SERVED_BY"] != "node" or not env.get("NODE_REVISION") or unready:
        return None
    production.env, production.content, production.sites = dict(env), content, sites
    stops = env["RAILS_REPLICAS"] == "0"
    # A Rails that may run by now stops again only once Node is healthy: until then it is the only way out.
    started = stops and any(state.get("RAILS_REPLICAS") != "0" for state in (production.applied, *production.unsure))
    # A Rails that stops again has no task any more.
    rails = {"RAILS_JOBS": "off", "RAILS_REPLICAS": "" if started else "0"} if stops else {}
    sent = production.try_push(NODE_REPLICAS="1", COMPOSE_PROFILES="node", **rails)
    if not production.healthy("node", env["NODE_REVISION"], timeout=300 if sent else 60):
        return None
    ended = f"{failure} — version précédente de Node remise : Node sert"
    if not started:
        return ended
    stopped = production.try_push(RAILS_REPLICAS="0")
    # Rails leaving can start Node again.
    if production.healthy("node", env["NODE_REVISION"], timeout=300 if stopped else 60):
        return ended if stopped else f"{ended}, Rails est resté allumé, sans tâches"


# Without Node's profile, Rails starts, takes the address once healthy, and its tasks once Node is gone. Each version
# is tried once.
def serve_with_rails(production, tried, failure):
    versions = {}
    for env, content, sites in tried:
        versions.setdefault(env["APP_REVISION"], (env, content, sites))
    for revision, (env, content, sites) in versions.items():
        production.env, production.content, production.sites = dict(env), content, sites
        started = False
        if env["SERVED_BY"] == "node" or not production.healthy("rails", revision):
            start = {"SERVED_BY": production.applied["SERVED_BY"], "RAILS_REPLICAS": "", "COMPOSE_PROFILES": ""}
            started = production.try_push(**start) or production.try_push()
        # Another version that was healthy a moment ago: no long wait for this one.
        other = production.rails_seen_healthy & (versions.keys() - {revision})
        if not production.healthy("rails", revision, timeout=120 if other else 420):
            continue
        if not (started and production.applied["SERVED_BY"] == "rails"):
            route = {"SERVED_BY": "rails", "RAILS_REPLICAS": "", "COMPOSE_PROFILES": ""}
            if not production.try_push(**route) and not production.try_push():
                continue
        production.revision = revision
        try:
            leave_node(production, revision)
        except SystemExit as unfinished:
            return f"{failure} — Rails a reçu l'adresse, retour à finir, relancer avec SERVED_BY=rails : {unfinished}"
        # Its tasks have just restarted it.
        if not production.healthy("rails", revision, timeout=420):
            return f"{failure} — personne ne sert : Rails a l'adresse mais n'est plus sain, Node est arrêté {LOGS}"
        return f"{failure} — Rails sert, avec les tâches programmées {LOGS}"


def to_rails(production, previous):
    env, revision = production.env, production.revision
    env["RAILS_REPLICAS"] = ""
    if production.has(SERVING["rails"]):
        return production.push()
    if env["SERVED_BY"] == "node":
        # Stopped, or not healthy whatever the .env says. A broken Node keeps nobody waiting for a running Rails.
        if production.rails_stopped or (not production.healthy("rails", timeout=60) and production.healthy("node")):
            previous = revision
            start_rails(production)
        # The Rails already running takes the route: a new revision of it starts last, once.
        production.push_even_without_node(SERVED_BY="rails", APP_REVISION=previous)
    leave_node(production, previous)


# Node leaves, also after a switch that never reached the route; then the scheduled tasks start in Rails.
def leave_node(production, previous):
    env = production.env
    env["APP_REVISION"] = previous
    stopped = production.try_push(NODE_REPLICAS="0", NODE_JOBS="0", COMPOSE_PROFILES="node")
    if not stopped and env["RAILS_JOBS"] != "on" and production.node_has_tasks and present(hostinger("/docker/lnclass/containers"), "node"):
        sys.exit("Rails a l'adresse, tâches programmées à vérifier : Node ne s'est pas arrêté, les deux les feraient. Relancer")
    production.push(**SERVING["rails"], APP_REVISION=production.revision)


# Rails does not run: nothing leaves Node before Rails is healthy (if it was sending to HQ, the first send restarts it
# without: set_hq); then the scheduled tasks, the route last.
def start_rails(production):
    production.push_even_without_node(APP_REVISION=production.revision)
    production.need("rails", production.revision, "Node garde l'adresse")
    # In maintenance nobody works; a Node that no longer works has no task to hand over: the route goes first.
    if production.maintenance or not production.healthy("node"):
        return
    if production.try_push(NODE_JOBS="0", COMPOSE_PROFILES="node") and production.healthy("node", timeout=120):
        production.push(RAILS_JOBS="on")
        production.need("rails", production.revision,
                        "Node garde l'adresse, sans tâches programmées : relancer avec SERVED_BY=node pour les lui rendre")


# Both /up read the base (js/apps/lnclass/src/server/app.ts for Node). Rails is the service « app ».
def containers_of(containers, side):
    service = {"rails": "app", "node": "node"}[side]
    return [c for c in containers if re.search(rf"(^|[-_]){service}[-_]\d+$", c.get("name") or "")]


def healthy(containers, side, revision=None):
    return any(c.get("health") == "healthy" and in_version(c, revision) for c in containers_of(containers, side))


def present(containers, side, revision=None):
    return any(c.get("state") not in ("exited", "dead", "created") and in_version(c, revision)
               for c in containers_of(containers, side))


def in_version(container, revision):
    return revision is None or (container.get("image") or "").endswith(":" + revision)


def wait_until(ready, timeout):
    deadline = time.monotonic() + timeout
    while not ready():
        if time.monotonic() >= deadline:
            return False
        time.sleep(5)
    return True


def deploy_test(compose_path, name, sha):
    if name != "develop":
        sys.exit(f"environnement inconnu : {name} (develop seulement : Staging n'existe plus)")
    spec = ENVIRONMENTS[name]
    revision = checked_revision(sha, spec["branch"])
    env, _ = existing_project(spec["project"])
    overlay_session_secrets(env, {k: v for k, v in SESSION_SECRETS.items() if k != "CLAUDE_AGENTAI_SECRET"})
    env.update({"APP_REVISION": revision, "WEB_ALIAS": spec["alias"]})
    check_and_send(spec["project"], compose_path, env, spec["sites"])


# A redeploy keeps the project's .env; a missing project is never created from nothing.
def existing_project(project):
    found = vps_project(project)
    if found is None:
        sys.exit(f"projet {project} absent du VPS : son .env se crée à la main, rien envoyé")
    return found


# compose: a content sent as it is, instead of the file's.
def check_and_send(project, compose_path, env, sites, compose=None):
    print(f"{project} — variables:", ", ".join(sorted(env)))
    if "RAILS_MASTER_KEY" not in env and "MASTER_KEY" not in env:
        sys.exit("ni RAILS_MASTER_KEY ni MASTER_KEY : l'application ne démarrerait pas")
    uncovered = [h for h in sites if h not in env.get("APP_HOSTS", "").split(",")]
    if uncovered:
        sys.exit(f"hôtes servis par Caddy absents d'APP_HOSTS (Rails les refuserait) : {uncovered}")
    # Also in a dry run: a file too long is refused before the build.
    content, environment = checked_contents(project, compose_path, env, compose)
    print(f"{project} — compose {len(content)} caractères, .env {len(environment)}, sur 8192")
    if "--dry-run" not in sys.argv:
        send(project, compose_path, env, compose)


# Full comment lines only (never « #! »): they stay in the repository and leave their place to the services.
def without_comments(text):
    return re.sub(r"^[ \t]*#(?!!).*\n", "", text, flags=re.M)


def checked_contents(project, compose_path, env, compose=None):
    with open(compose_path) as file:
        content = compose or without_comments(file.read())
    environment = "\n".join(f"{k}={quote(v)}" for k, v in env.items()) + "\n"
    # Hostinger refuses a compose file or a .env over 8192 characters with a bare 422: say which one and by how much.
    for name, text in ((compose_path, content), (f".env de {project}", environment)):
        if len(text) > 8192:
            sys.exit(f"{name}: {len(text)} caractères, Hostinger en accepte 8192 au plus")
    return content, environment


def send(project, compose_path, env, compose=None):
    content, environment = checked_contents(project, compose_path, env, compose)
    result = hostinger("/docker", {"project_name": project, "content": content,
                                   "environment": environment}, "POST")
    print("Hostinger:", {k: result.get(k) for k in ("id", "name", "state") if k in result})
    wait_for_action(result["id"])


# A 2xx only means "queued": the compose "up" itself can still fail (missing image, bad file).
def wait_for_action(action_id, timeout=900):
    deadline, delay, state = time.time() + timeout, 3, None
    while time.time() < deadline:
        time.sleep(delay)
        try:
            state = hostinger(f"/actions/{action_id}").get("state")
        except SystemExit as failure:
            # The action goes on without us: one lost answer is not its failure.
            print(failure)
        if state == "success":
            print("Hostinger: action terminée")
            return
        if state == "error":
            sys.exit("Hostinger: action en ÉCHEC, lire script/hostinger/journaux.py <projet>")
        delay = min(delay * 2, 30)
    sys.exit(f"Hostinger: action toujours « {state} » après {timeout} s")


# A one-off project: started, followed in its logs until its OK or ECHEC line, then deleted from the VPS
# (containers and .env), whatever the outcome, an error or a cancelled run included.
def run_once(project, compose_path, env, ok, failed, timeout):
    # Another environment's build holds the same project name: wait for it to be gone, 20 min at most.
    waited = 0
    while vps_env(project) is not None:
        if waited >= 1200:
            sys.exit(f"{project} toujours sur le VPS après 20 min : un autre déploiement construit, ou un projet "
                     f"orphelin à supprimer (script/hostinger/journaux.py {project})")
        print(f"{project} déjà sur le VPS : attente ({waited // 60} min)")
        time.sleep(20)
        waited += 20
    # Two runs may start in the same 20 s: the project is this one's only with the same revision and the same images.
    mine = lambda found: all((found or {}).get(key, "") == env[key] for key in ("APP_REVISION", "IMAGES"))
    built = f"{ok} {env['IMAGES']} {env['APP_REVISION']}"
    outcome, lines, replaced = None, [], False
    try:
        send(project, compose_path, env)
        deadline = time.time() + timeout
        while outcome is None and time.time() < deadline:
            time.sleep(20)
            if not mine(vps_env(project)):
                # Another deployment replaced this project: it is its build now, left running.
                replaced = True
                sys.exit(f"{project} remplacé sur le VPS par un autre déploiement : rien supprimé, relancer ce run")
            lines = [e.get("line", "") for s in hostinger(f"/docker/{project}/logs") for e in s.get("entries", [])]
            outcome = failed if any(failed in l for l in lines) else ok if any(built in l for l in lines) else None
    finally:
        # GitHub sends a second signal a few seconds after the first: it must not stop the deletion.
        for number in (signal.SIGINT, signal.SIGTERM):
            signal.signal(number, signal.SIG_IGN)
        if not replaced and mine(vps_env(project)):
            result = hostinger(f"/docker/{project}/down", method="DELETE")
            if result.get("id"):
                wait_for_action(result["id"])
            print(f"projet {project} supprimé du VPS")
    if outcome != ok:
        # The logs leave with the project: the end is printed here, secrets masked.
        print("\n".join(mask(l)[:300] for l in lines[-30:]))
        sys.exit(f"{project} : {outcome or 'aucun verdict après ' + str(timeout) + ' s'}")
    print(outcome)


if __name__ == "__main__":
    main()

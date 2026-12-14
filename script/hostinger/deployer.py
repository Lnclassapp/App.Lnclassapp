# Deploys the Lnclass environments on the Hostinger VPS (ADR-0140). Prints names and statuses only, never a value.
# Usage: python3 -I script/hostinger/deployer.py deploy/hostinger/compose.yaml <sha>          production ("lnclass")
#        python3 -I script/hostinger/deployer.py test deploy/hostinger/test.yaml staging|develop <sha>
#        python3 -I script/hostinger/deployer.py construction deploy/hostinger/construction.yaml <sha>
#        --dry-run on any of them: prints the variable names, sends nothing.
# Where the variables come from, first found wins:
#   1. the session's environment, for the secrets: LNCLASS_RAILS_MASTER_KEY, LNCLASS_R2_ACCESS_KEY_ID,
#      LNCLASS_R2_SECRET_ACCESS_KEY, LNCLASS_CLAUDE_AGENTAI_SECRET, GH_DEPLOY_TOKEN (variables of the Claude Code
#      environment, set by the owner, or secrets of the GitHub Environments, .github/workflows/deploiement.yml),
#      plus HOSTINGER_API_TOKEN (the Hostinger API token, sent as a Bearer header when set);
#   2. the .env the project already has on the VPS (read back through the Hostinger API): a redeploy keeps it.
#      A project that is not on the VPS yet is refused: its .env is created by hand, never guessed.
# <sha>: a full commit of origin/main (production), origin/Staging or origin/Develop. The one-off construction project
# is deleted from the VPS once its container has finished.
import json, os, re, subprocess, sys, time, urllib.request, urllib.error

VM = 2172236
API = f"https://developers.hostinger.com/api/vps/v1/virtual-machines/{VM}"
TEST_HOST = "srv2172236.hstgr.cloud"
R2_ENDPOINT = "https://52eb657a0814d7799bf3eb3e735109ad.r2.cloudflarestorage.com"

ENVIRONMENTS = {
    "production": {"project": "lnclass", "branch": "main"},
    "staging": {"project": "lnclass-staging", "branch": "Staging",
                "alias": "staging-app", "sites": ["staging.lnclass.com", "app-staging.lnclass.com"]},
    "develop": {"project": "lnclass-develop", "branch": "Develop",
                "alias": "develop-app", "sites": ["develop.lnclass.com", "app-develop.lnclass.com"]},
}
# Secrets the owner keeps in the Claude Code environment (2026-11-17) and in the GitHub Environments.
SESSION_SECRETS = {"RAILS_MASTER_KEY": "LNCLASS_RAILS_MASTER_KEY", "MASTER_KEY": "LNCLASS_RAILS_MASTER_KEY",
                   "CLAUDE_AGENTAI_SECRET": "LNCLASS_CLAUDE_AGENTAI_SECRET"}
R2_SECRETS = {"BUCKET_ACCESS_KEY_ID": "LNCLASS_R2_ACCESS_KEY_ID", "BUCKET_SECRET_ACCESS_KEY": "LNCLASS_R2_SECRET_ACCESS_KEY"}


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


# The .env a project has on the VPS, or None when the project is not there.
def vps_env(project):
    found = hostinger(f"/docker/{project}", missing_ok=True)
    # An absent project answers 200 with an empty compose file and no environment.
    if found is None or (isinstance(found, dict) and not found.get("content") and found.get("environment") is None):
        return None
    if not isinstance(found, dict) or not isinstance(found.get("environment"), str):
        sys.exit(f"Hostinger : .env du projet {project} illisible, rien envoyé")
    return parse_env(found["environment"])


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
        return construction(sys.argv[2], sys.argv[3])
    if sys.argv[1] == "test":
        return deploy_test(sys.argv[2], sys.argv[3], sys.argv[4])
    return deploy_production(sys.argv[1], sys.argv[2])


def construction(compose_path, sha):
    branches = [e["branch"] for e in ENVIRONMENTS.values()]
    on_branch = lambda b: (subprocess.run(["git", "fetch", "-q", "origin", b]).returncode == 0 and
                           subprocess.run(["git", "merge-base", "--is-ancestor", sha, "FETCH_HEAD"]).returncode == 0)
    if not re.fullmatch(r"[0-9a-f]{40}", sha) or not any(on_branch(b) for b in branches):
        sys.exit(f"révision : SHA complet d'un commit de {', '.join(branches)} attendu")
    token = os.environ.get("GH_DEPLOY_TOKEN")
    if not token:
        sys.exit("GH_DEPLOY_TOKEN absent de l'environnement : rien construit")
    env = {"APP_REVISION": sha, "GH_DEPLOY_TOKEN": token}
    if "--dry-run" in sys.argv:
        return print("variables:", ", ".join(sorted(env)))
    run_once("lnclass-construction", compose_path, env, "CONSTRUCTION OK", "CONSTRUCTION ECHEC", 3600)


def deploy_production(compose_path, sha):
    revision = checked_revision(sha, "main")
    env = existing_env("lnclass")
    overlay_session_secrets(env, {**SESSION_SECRETS, **R2_SECRETS})
    env.update({"BUCKET_ENDPOINT": R2_ENDPOINT, "BUCKET_NAME": "lnclass-production", "BUCKET_REGION": "auto",
                "APP_REVISION": revision})
    env["APP_REPLICAS"] = os.environ.get("APP_REPLICAS") or env.get("APP_REPLICAS") or "1"
    env["SITE_ADDRESSES"] = os.environ.get("SITE_ADDRESSES") or env.get("SITE_ADDRESSES") or "lnclass.com, www.lnclass.com"
    sites = [h.strip() for h in env["SITE_ADDRESSES"].split(",") if h.strip()]
    # The server's own name is only allowed while a test serves it (it is behind the Cloudflare-only firewall).
    hosts = [h for h in env.get("APP_HOSTS", "").split(",") if h and h != TEST_HOST]
    env["APP_HOSTS"] = ",".join(hosts + ([TEST_HOST] if TEST_HOST in sites else []))
    check_and_send("lnclass", compose_path, env, sites)


def deploy_test(compose_path, name, sha):
    if name not in ("staging", "develop"):
        sys.exit(f"environnement inconnu : {name} (staging ou develop)")
    spec = ENVIRONMENTS[name]
    revision = checked_revision(sha, spec["branch"])
    env = existing_env(spec["project"])
    overlay_session_secrets(env, {k: v for k, v in SESSION_SECRETS.items() if k != "CLAUDE_AGENTAI_SECRET"})
    env.update({"APP_REVISION": revision, "WEB_ALIAS": spec["alias"]})
    check_and_send(spec["project"], compose_path, env, spec["sites"])


# A redeploy keeps the project's .env; a missing project is never created from nothing.
def existing_env(project):
    env = vps_env(project)
    if env is None:
        sys.exit(f"projet {project} absent du VPS : son .env se crée à la main, rien envoyé")
    return env


def check_and_send(project, compose_path, env, sites):
    print(f"{project} — variables:", ", ".join(sorted(env)))
    if "RAILS_MASTER_KEY" not in env and "MASTER_KEY" not in env:
        sys.exit("ni RAILS_MASTER_KEY ni MASTER_KEY : l'application ne démarrerait pas")
    uncovered = [h for h in sites if h not in env.get("APP_HOSTS", "").split(",")]
    if uncovered:
        sys.exit(f"hôtes servis par Caddy absents d'APP_HOSTS (Rails les refuserait) : {uncovered}")
    if "--dry-run" not in sys.argv:
        send(project, compose_path, env)


def send(project, compose_path, env):
    content = open(compose_path).read()
    # Hostinger refuses a compose file over 8192 characters with a bare 422: say which file and by how much.
    if len(content) > 8192:
        sys.exit(f"{compose_path}: {len(content)} caractères, Hostinger en accepte 8192 au plus")
    result = hostinger("/docker", {"project_name": project, "content": content,
                                   "environment": "\n".join(f"{k}={quote(v)}" for k, v in env.items()) + "\n"}, "POST")
    print("Hostinger:", {k: result.get(k) for k in ("id", "name", "state") if k in result})
    wait_for_action(result["id"])


# A 2xx only means "queued": the compose "up" itself can still fail (missing image, bad file).
def wait_for_action(action_id, timeout=900):
    deadline, delay, state = time.time() + timeout, 3, None
    while time.time() < deadline:
        time.sleep(delay)
        state = hostinger(f"/actions/{action_id}").get("state")
        if state == "success":
            print("Hostinger: action terminée")
            return
        if state == "error":
            sys.exit("Hostinger: action en ÉCHEC, lire script/hostinger/journaux.py <projet>")
        delay = min(delay * 2, 30)
    sys.exit(f"Hostinger: action toujours « {state} » après {timeout} s")


# A one-off project: started, followed in its logs until its OK or ECHEC line, then deleted from the VPS
# (containers and .env), whatever the outcome.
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
    send(project, compose_path, env)
    deadline, outcome, lines = time.time() + timeout, None, []
    # The verdict must name this revision: two deployments of other branches may start in the same 20 s.
    revision = env.get("APP_REVISION", "")
    while outcome is None and time.time() < deadline:
        time.sleep(20)
        current = vps_env(project) or {}
        if current.get("APP_REVISION", "") != revision:
            # Another deployment replaced this project: it is its build now, left running.
            sys.exit(f"{project} remplacé sur le VPS par un autre déploiement : rien supprimé, relancer ce run")
        lines = [e.get("line", "") for s in hostinger(f"/docker/{project}/logs") for e in s.get("entries", [])]
        outcome = (failed if any(failed in l for l in lines) else
                   ok if any(ok in l and revision in l for l in lines) else None)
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

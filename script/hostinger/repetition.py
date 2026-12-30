# Rehearses the switch Rails → Node → Rails → Node on a throwaway copy of the real base, on the VPS where data and keys
# must stay (js/trial/rehearsal/README.md). The log is public: it only ever holds the lines LINE recognises.
# Usage: python3 -I script/hostinger/repetition.py repeter <sha>     sends deploy/hostinger/repetition.yaml, follows it, deletes it
#        python3 -I script/hostinger/repetition.py essai <sha>       every check that sends nothing
#        python3 -I script/hostinger/repetition.py nettoyer          deletes a rehearsal left on the VPS, and nothing else
# <sha>: the revision of Node to try, on origin/Develop or origin/main. Rails is the one the production serves.
# REPETITION_RUN: the mark of this run in the project's .env. « nettoyer » then only deletes that run's project.
import importlib.util, os, re, secrets, signal, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("deployer", os.path.join(HERE, "deployer.py"))
deployer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deployer)

PROJECT = "lnclass-repetition"
PRODUCTION = deployer.ENVIRONMENTS["production"]["project"]
COMPOSE = os.path.join(HERE, "..", "..", "deploy", "hostinger", "repetition.yaml")
# deployer.py only knows « lnclass-node »: an image published under this name can be tried, never served.
deployer.NODE_IMAGE = "lnclassapp/lnclass-node-repetition"
# What the copy takes from the production's .env besides the keys: what changes a page, nothing that opens a service.
FLAGS = ("SCHOOL_SPACE_ENABLED", "TEACHER_ANNOUNCEMENTS_ENABLED")
MARK = "REPETITION_RUN"
TIMEOUT = 1800
# deployer.py ends with sys.exit when the API refuses; a cut connection or an unreadable answer are the two others.
FAILURES = (SystemExit, OSError, ValueError)

# The words of js/trial/rehearsal/src/lines.ts.
STEPS = ("reseau-ferme sauvegarde rails-demarre lignes-avant cartes seconds-facteurs sessions codes-secrets pages-rails "
         "connexion-rails bascule-vers-node pages-node ecrit-node-lu-rails ecrit-rails-lu-node retour-a-rails "
         "pages-rails-retour seconde-bascule pages-node-retour lignes-apres taches-node fin").split()
CAUSES = ("ouvert absente ancienne memoire illisible restauration delai arret connexion sql droits schema statut session "
          "ecart compte cle forme autre").split()
NAMES = ("secondes age_minutes taille_mo tables lignes tables_en_baisse total lisibles conformes vivantes eleves "
         "enseignants directions equipe statut etapes echecs").split()
LINE = re.compile(rf"(?:^|\s)(repetition (?P<step>{'|'.join(STEPS)}) (?P<verdict>OK|ECHEC)(?: cause=(?:{'|'.join(CAUSES)}))?"
                  rf"(?: (?:{'|'.join(NAMES)})=(?:\d{{1,8}}(?:\.\d)?|<5|\?))*)\s*$")
STATES = ("created", "running", "restarting", "exited", "paused", "dead", "removing")


def known_revision(sha):
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        sys.exit("révision : le SHA complet (40 caractères) d'un commit de Develop ou de main est attendu")
    for branch in ("Develop", "main"):
        try:
            return deployer.checked_revision(sha, branch)
        except SystemExit:
            continue
    sys.exit("révision absente de origin/Develop et de origin/main : rien envoyé")


# The copy has the production's schema: a Node that expects a later one would fail for a reason that is not the switch.
def migrations_ahead(served, tried):
    found = subprocess.run(["git", "diff", "--name-only", "--diff-filter=A", served, tried, "--", "db/migrate"],
                           cwd=HERE + "/../..", capture_output=True, text=True)
    if found.returncode != 0:
        sys.exit("migrations impossibles à comparer (historique git incomplet) : rien envoyé")
    return found.stdout.split()


# Only what the compose file names: neither the password of the base, nor push, mail, AI or bucket keys.
def environment(served, tried, mark):
    source = dict(served)
    deployer.overlay_session_secrets(source, {"RAILS_MASTER_KEY": deployer.SESSION_SECRETS["RAILS_MASTER_KEY"],
                                              **deployer.SESSION_SECRETS_NODE})
    env = {"APP_REVISION": served.get("APP_REVISION"), "NODE_REVISION": tried, MARK: mark,
           "RAILS_MASTER_KEY": source.get("RAILS_MASTER_KEY") or source.get("MASTER_KEY"),
           **{name: source.get(name) for name in deployer.NODE_SECRETS}}
    missing = [deployer.SESSION_SECRETS_NODE.get(name, name) for name, value in env.items() if not value]
    if missing:
        sys.exit(f"répétition refusée, rien envoyé — variables absentes : {', '.join(missing)}")
    if not re.fullmatch(r"[0-9a-f]{40}", env["APP_REVISION"]):
        sys.exit("APP_REVISION de la production n'est pas un SHA complet : rien envoyé")
    return {**env, **{name: served[name] for name in FLAGS if served.get(name)}}


def refuse_existing():
    if PROJECT in [e["project"] for e in deployer.ENVIRONMENTS.values()]:
        sys.exit(f"{PROJECT} est le nom d'un environnement servi : rien envoyé")
    if deployer.vps_env(PROJECT) is not None:
        sys.exit(f"{PROJECT} est déjà sur le VPS : rien envoyé, rien supprimé (mode « nettoyer » pour un reste)")


def containers(project):
    found = deployer.hostinger(f"/docker/{project}/containers", missing_ok=True)
    return [c for c in found if isinstance(c, dict)] if isinstance(found, list) else []


def picture(project):
    return sorted((str(c.get("name")), str(c.get("image")), str(c.get("state"))) for c in containers(project))


# Everything else in the logs is counted, never shown.
def read_logs():
    logs = deployer.hostinger(f"/docker/{PROJECT}/logs", missing_ok=True)
    services = [s for s in logs if isinstance(s, dict)] if isinstance(logs, list) else []
    lines = [str(e.get("line", "")) for s in services for e in s.get("entries") or [] if isinstance(e, dict)]
    found = [LINE.search(line) for line in lines]
    return [m for m in found if m], found.count(None)


def follow(timeout):
    seen, deadline, stopped, refused, hidden = {}, time.monotonic() + timeout, False, 0, 0
    while True:
        try:
            matches, hidden = read_logs()
            refused = 0
        except FAILURES:
            matches, refused = [], refused + 1
            if refused == 5:
                return "journal illisible cinq fois de suite"
        for m in matches:
            if m["step"] not in seen:
                seen[m["step"]] = m["verdict"]
                print(m[1], flush=True)
        if "fin" in seen or stopped or time.monotonic() >= deadline:
            break
        if refused:
            time.sleep(10)
            continue
        # Read once more after the program has stopped: its last lines may have been written in between.
        stopped = any(re.search(r"(^|[-_])runner[-_]\d+$", str(c.get("name"))) and c.get("state") in ("exited", "dead")
                      for c in containers(PROJECT))
        if not stopped:
            time.sleep(10)
    print(f"autres lignes du journal, non montrées : {hidden}")
    if "fin" not in seen:
        states = [str(c.get("state")) for c in containers(PROJECT)]
        print("conteneurs :", ", ".join(f"{s}={states.count(s)}" for s in STATES if s in states) or "aucun")
        return "programme arrêté avant son verdict" if stopped else f"aucun verdict après {timeout} s"
    absent = [step for step in STEPS if step not in seen]
    failed = [step for step, verdict in seen.items() if verdict != "OK"]
    if absent or failed:
        return f"étapes en échec : {', '.join(failed) or 'aucune'} ; non jouées : {', '.join(absent) or 'aucune'}"
    return None


# The project has no volume of its own (repetition.yaml): « down » cannot take one from the production. `mark`: only that
# run's project; `sent`: this process has just created it, so an unreadable .env does not save it either.
def remove(mark=None, sent=False):
    for _ in range(3):
        try:
            env = deployer.vps_env(PROJECT)
        except FAILURES:
            env = {MARK: mark} if sent else {}
        if env is None:
            break
        if env and (MARK not in env or (mark and env[MARK] != mark)):
            sys.exit(f"{PROJECT} n'est pas celui de ce run : rien supprimé, à regarder dans hPanel")
        if env:
            take_down()
        time.sleep(5)
    # Gone only when the VPS says it does not know it.
    if deployer.vps_env(PROJECT) is not None or containers(PROJECT):
        sys.exit(f"{PROJECT} TOUJOURS sur le VPS : relancer « nettoyer », ou le supprimer dans hPanel")
    print(f"{PROJECT} : absent du VPS, vérifié")


def take_down():
    try:
        result = deployer.hostinger(f"/docker/{PROJECT}/down", method="DELETE", missing_ok=True)
        if isinstance(result, dict) and result.get("id"):
            deployer.wait_for_action(result["id"], 300)
    except FAILURES as error:
        print(f"suppression à refaire ({type(error).__name__})")


# The API's refusal is worth reading, unless it quotes the .env it was sent.
def send(env):
    try:
        deployer.send(PROJECT, COMPOSE, env)
    except SystemExit as error:
        private = [env[name] for name in ("RAILS_MASTER_KEY", *deployer.NODE_SECRETS)]
        sys.exit("envoi refusé par Hostinger" if any(value in str(error) for value in private) else str(error))


def rehearse(sha, mark, dry):
    tried = known_revision(sha)
    refuse_existing()
    served = deployer.existing_env(PRODUCTION)
    env = environment(served, tried, mark)
    print("variables:", ", ".join(sorted(env)))
    print(f"Rails {env['APP_REVISION'][:12]} (production), Node {tried[:12]} (à essayer)")
    ahead = migrations_ahead(env["APP_REVISION"], tried)
    if ahead:
        sys.exit(f"{len(ahead)} migration(s) que la production n'a pas encore : livrer d'abord, ou essayer une révision "
                 "plus ancienne. Rien envoyé")
    if not deployer.image_published(tried):
        sys.exit(f"image ghcr.io/{deployer.NODE_IMAGE}:{tried} absente ou privée : rien envoyé")
    if dry:
        return print("essai : rien envoyé")
    before, failure, started = picture(PRODUCTION), None, time.monotonic()
    try:
        send(env)
        failure = follow(TIMEOUT)
    finally:
        # GitHub sends a second signal a few seconds after the first: it must not stop the deletion.
        for number in (signal.SIGINT, signal.SIGTERM):
            signal.signal(number, signal.SIG_IGN)
        remove(mark, sent=True)
    print(f"durée totale : {time.monotonic() - started:.0f} s")
    if picture(PRODUCTION) != before:
        sys.exit("les conteneurs de la production ont changé pendant la répétition : un déploiement ? À vérifier")
    print("conteneurs de la production : inchangés")
    if failure:
        sys.exit(f"RÉPÉTITION ECHEC — {failure}")
    print("RÉPÉTITION OK")


def main(arguments):
    # A cancelled run ends with SIGTERM: the deletion below still has to happen.
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    mode, mark = arguments[0] if arguments else "", os.environ.get(MARK)
    if mode == "nettoyer" and len(arguments) == 1:
        return remove(mark)
    if mode in ("repeter", "essai") and len(arguments) == 2:
        return rehearse(arguments[1], mark or secrets.token_hex(8), mode == "essai")
    sys.exit("usage : repetition.py repeter|essai <sha> | nettoyer")


if __name__ == "__main__":
    main(sys.argv[1:])

# Tests of script/hostinger/deployer.py (pure helpers, and the production on a simulated VPS). Run: python3 -I test/script/hostinger/deployer_test.py
import contextlib, importlib.util, io, os, pathlib, re, signal, subprocess, tempfile, unittest
from unittest import mock

path = pathlib.Path(__file__).resolve().parents[3] / "script" / "hostinger" / "deployer.py"
spec = importlib.util.spec_from_file_location("deployer", path)
deployer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deployer)


class ParseEnvTest(unittest.TestCase):
    def test_ignores_blank_lines_and_comments(self):
        text = "# commentaire\n\nA=1\n   # indenté\nB='deux'\n#C=3\nD=a=b\n"
        self.assertEqual(deployer.parse_env(text), {"A": "1", "B": "deux", "D": "a=b"})


class MaskTest(unittest.TestCase):
    def test_masks_every_github_token_prefix(self):
        for prefix in ("github_pat_", "ghp_", "ghs_", "gho_", "ghu_", "ghr_"):
            self.assertEqual(deployer.mask(f"token {prefix}AbC123xyz fin"), "token [masqué] fin", prefix)

    def test_masks_credentials_in_urls(self):
        self.assertEqual(deployer.mask("postgres://user:secret@db/x"), "[masqué]db/x")

    def test_leaves_ordinary_lines(self):
        self.assertEqual(deployer.mask("ghost_town started"), "ghost_town started")


COMPOSE = str(path.parents[2] / "deploy" / "hostinger" / "compose.yaml")
RAILS, NODE = deployer.SERVING["rails"], deployer.SERVING["node"]


KEYS = {name: "x" for name in deployer.NODE_SECRETS}
SERVED = {**KEYS, **NODE, "NODE_REVISION": "neuve"}
RAILS_OFF = {**SERVED, "RAILS_REPLICAS": "0"}
# Ce que compose.yaml vide dans le service « app » : tout autre changement du .env recrée le conteneur de Rails.
BLANK = re.search(r"&rails-env\n.*?<<: \{(.*?)\}", open(COMPOSE).read(), re.S)[1]
BLANK = re.findall(r'(\w+): ""', BLANK)


# Le VPS simulé : ses conteneurs suivent le dernier envoi réussi. Un envoi en échec change son .env et son compose, et
# retire Node s'il change sa version, ses clés, ses tâches ou sa section : « up » l'enlève avant de jouer avant-node.
class Vps:
    has_node = True
    # Les versions qui ne savent pas lire le secret de HQ.
    without_hq = ()

    def __init__(self, env, sick=(), fails=lambda _state: False):
        self.env = {"APP_REVISION": "ancienne", "APP_REPLICAS": "1", **RAILS, **env}
        self.sick, self.fails, self.sent, self.applied, self.containers = sick, fails, [], [], {}
        self.jobs, self.both, self.rails_restarts, self.down = {}, False, 0, False
        # Le compose du VPS, et celui du dépôt.
        self.compose = self.file = "services: {}"
        self.node = self.node_of(self.env)
        self.up(self.env)

    def node_of(self, state):
        return [self.compose, *(state.get(name) for name in deployer.NODE_OWN)]

    def up(self, state):
        rails = state["APP_REPLICAS"] != "0" and state.get("RAILS_REPLICAS") != "0"
        self.containers["rails"] = ("lnclass-app-1", "lnclass-app:" + state["APP_REVISION"]) if rails else None
        self.jobs["rails"] = rails and state["RAILS_JOBS"] == "on"
        # Un service dont le profil est absent est laissé tel quel.
        if state["COMPOSE_PROFILES"] == "node":
            node = ("lnclass-node-1", "lnclass-node:" + state.get("NODE_REVISION", "absente"))
            self.containers["node"] = node if state["NODE_REPLICAS"] == "1" else None
            self.jobs["node"] = bool(self.containers["node"]) and state["NODE_JOBS"] != "0"
            self.node = self.node_of(state)
        self.both = self.both or all(self.jobs.get(side) for side in ("rails", "node"))

    def receive(self, _project, _path, state, _sites, content=None):
        seen = [{name: value for name, value in env.items() if name not in BLANK} for env in (self.env, state)]
        self.rails_restarts += seen[0] != seen[1]
        self.env, self.compose = dict(state), content or self.file
        self.sent.append(dict(state))
        if self.fails({**state, "compose": self.compose}):
            if state["COMPOSE_PROFILES"] == "node" and state["NODE_REPLICAS"] == "1" and self.node_of(state) != self.node:
                self.containers["node"], self.jobs["node"] = None, False
            raise SystemExit("Hostinger: action en ÉCHEC")
        self.up(state)
        self.applied.append({**state, "containers": dict(self.containers)})

    def hostinger(self, asked, **_options):
        if asked == "/docker/lnclass":
            return {"content": self.compose, "environment": "\n".join(f"{k}={deployer.quote(v)}" for k, v in self.env.items())}
        if self.down and self.sent:
            if self.down == "illisible":
                return ["illisible"]
            raise SystemExit("Hostinger GET: injoignable")
        return [{"name": name, "image": image, "state": "running",
                 "health": "unhealthy" if side in self.sick or f"{side}:{image.split(':')[-1]}" in self.sick else "healthy"}
                for side, (name, image) in ((side, c) for side, c in self.containers.items() if c)]

    def deploy(self, target="", rails="", revision="neuve", dry=False, **changes):
        self.sent, self.applied = [], []
        with mock.patch.dict(os.environ, {"SERVED_BY": target, "RAILS_REPLICAS": rails, **changes}), \
             mock.patch.object(deployer, "checked_revision", lambda sha, _branch: sha), \
             mock.patch.object(deployer, "check_and_send", self.receive), \
             mock.patch.object(deployer.sys, "argv", ["deployer.py"] + ["--dry-run"] * dry), \
             mock.patch.object(deployer, "in_revision", self.in_revision), \
             mock.patch.object(deployer, "wait_until", lambda ready, _timeout: ready()), \
             mock.patch.object(deployer, "hostinger", self.hostinger), contextlib.redirect_stdout(io.StringIO()) as output:
            try:
                deployer.deploy_production(COMPOSE, revision)
            except SystemExit as refusal:
                return str(refusal)
        return output.getvalue()

    def in_revision(self, sha, path):
        return sha not in self.without_hq if path == deployer.HQ_READER else self.has_node

    def route(self):
        return [s["SERVED_BY"] for s in self.applied]


class ServeProductionTest(unittest.TestCase):
    # À chaque envoi : le côté servi a un conteneur, et les tâches ne sont jamais des deux côtés.
    def check(self, vps, before):
        states = [{**RAILS, "APP_REPLICAS": "1", **before}, *vps.applied]
        for state in vps.applied:
            self.assertIsNotNone(state["containers"].get(state["SERVED_BY"]), state)
        self.assertFalse(vps.both)
        for one, two in zip(states, states[1:]):
            self.assertFalse(one["RAILS_JOBS"] != two["RAILS_JOBS"] and one["NODE_JOBS"] != two["NODE_JOBS"], (one, two))

    def assertState(self, vps, expected, **more):
        self.assertEqual({**vps.env, **expected, **more}, vps.env)

    def test_a_revision_older_than_the_node_image_is_refused_before_anything_is_sent(self):
        vps = Vps(KEYS)
        vps.has_node = False
        self.assertIn("antérieure à l'image lnclass-node", str(vps.deploy("node")))
        self.assertEqual([], vps.sent)

    def test_by_default_rails_serves_in_one_deployment_and_nothing_about_node_is_sent(self):
        vps = Vps({})
        vps.deploy()
        self.assertEqual(len(vps.sent), 1)
        self.assertState(vps, RAILS, RAILS_REPLICAS="", APP_REVISION="neuve")
        self.assertNotIn("NODE_REVISION", vps.env)

    def test_to_node_and_back_with_the_elapsed_time(self):
        vps = Vps(KEYS)
        self.assertRegex(vps.deploy("node"), r"servie par node en \d+ s")
        self.assertEqual(vps.route(), ["rails", "node", "node", "node"])
        self.assertState(vps, NODE, RAILS_REPLICAS="")
        self.check(vps, KEYS)
        before = vps.env
        self.assertRegex(vps.deploy("rails", revision="suivante"), r"servie par rails en \d+ s")
        # La version de Rails ne change qu'au dernier envoi : il ne redémarre qu'une fois.
        self.assertEqual([(s["SERVED_BY"], s["APP_REVISION"]) for s in vps.applied],
                         [("rails", "neuve"), ("rails", "neuve"), ("rails", "suivante")])
        self.assertState(vps, RAILS)
        self.check(vps, before)

    def test_node_is_refused_without_its_keys_or_its_health(self):
        vps = Vps({})
        self.assertIn("NODE_SECRET_KEY_BASE", vps.deploy("node"))
        self.assertEqual(vps.sent, [])
        for sick, end in (("node", "Rails sert toujours"), ("rails", "personne ne sert")):
            vps = Vps(KEYS, sick=[sick])
            self.assertIn(end, vps.deploy("node"))
            self.assertEqual([(s["SERVED_BY"], s["NODE_JOBS"]) for s in vps.sent], [("rails", "0")])

    def test_an_unknown_side_or_setting_is_refused(self):
        for asked in (("python", ""), ("node", "2"), ("", "off")):
            vps = Vps(RAILS_OFF)
            self.assertIn("attendu", vps.deploy(*asked))
            self.assertEqual(vps.sent, [])
        self.assertIn("attendu", vps.deploy(HQ="ouvert"))
        self.assertEqual(vps.sent, [])

    def test_hq_opens_only_when_asked_then_stays_open_until_it_is_cut(self):
        vps = Vps(RAILS_OFF)
        for asked, revision, expected in (("", "neuve", {}), ("1", "neuve", deployer.HQ_OPEN),
                                          ("", "suivante", deployer.HQ_OPEN), ("0", "suivante", {}), ("", "neuve", {})):
            self.assertIn("servie par node", vps.deploy(revision=revision, HQ=asked))
            self.assertState(vps, RAILS_OFF, NODE_REVISION=revision)
            self.assertEqual({name: value for name, value in vps.env.items() if name.startswith("HQ_")}, expected)
        self.assertNotIn("FACTS_SECRET", " ".join(vps.env))

    def test_hq_is_refused_with_nothing_sent_unless_the_node_that_sends_can_read_the_secret(self):
        for state, target, without, end in ((RAILS_OFF, "", ("neuve",), "déployer d'abord"), (RAILS_OFF, "", ("suivante",), "déployer d'abord"),
                                            (RAILS_OFF, "rails", (), "Rails servirait"), (KEYS, "", (), "Rails servirait")):
            vps = Vps(state)
            vps.without_hq = without
            self.assertIn(end, vps.deploy(target, revision="suivante", HQ="1"))
            self.assertEqual(vps.sent, [])

    # Un ancien Node ne démarre pas avec HQ_URL sans secret.
    def test_going_back_to_a_revision_that_cannot_read_the_secret_cuts_hq(self):
        vps = Vps({**RAILS_OFF, **deployer.HQ_OPEN})
        vps.without_hq = ("vieille",)
        self.assertIn("::notice::envoi vers HQ coupé", vps.deploy(revision="vieille"))
        self.assertTrue(all(not state.get("HQ_URL") for state in vps.sent))
        self.assertEqual(vps.containers["node"][1], "lnclass-node:vieille")

    # Le volume de HQ absent : Docker refuse l'envoi, et la production revient à ce qu'elle avait.
    def test_a_failed_opening_leaves_production_as_it_was(self):
        vps = Vps(RAILS_OFF, fails=lambda state: state.get("HQ_VOLUME") == "lnclass-hq_passage")
        self.assertIn("ÉCHEC", vps.deploy(HQ="1"))
        self.assertFalse(vps.env.get("HQ_URL"))
        self.assertEqual(vps.containers["node"][1], "lnclass-node:neuve")

    # Rails servait : l'échec laisse les réglages dans le .env, et la bascule suivante ne les a pas demandés.
    def test_an_opening_that_failed_from_rails_does_not_open_hq_later(self):
        vps = Vps(KEYS, fails=lambda state: state.get("HQ_VOLUME") == "lnclass-hq_passage")
        self.assertIn("ÉCHEC", vps.deploy("node", HQ="1"))
        vps.fails = lambda state: False
        self.assertIn("servie par node", vps.deploy("node"))
        self.assertFalse(vps.env.get("HQ_URL"))

    def test_a_cut_that_failed_says_that_hq_is_still_open(self):
        vps = Vps({**RAILS_OFF, **deployer.HQ_OPEN}, fails=lambda state: not state.get("HQ_URL"))
        self.assertRegex(vps.deploy(HQ="0"), "ÉCHEC.*envoi vers HQ toujours ouvert")
        self.assertEqual(vps.env.get("HQ_URL"), "https://lnclasshq.com")

    # Le volume disparu une fois l'envoi ouvert : rendre l'adresse à Rails n'en dépend pas, et HQ=0 suffit à Node.
    def test_a_vanished_volume_holds_back_neither_rails_nor_node_without_hq(self):
        def gone(state):
            return state["COMPOSE_PROFILES"] == "node" and state.get("HQ_VOLUME") == "lnclass-hq_passage"
        for target, asked, end in (("rails", "", "servie par rails"), ("node", "0", "servie par node")):
            vps = Vps({**SERVED, **deployer.HQ_OPEN}, fails=gone)
            self.assertIn(end, vps.deploy(target, HQ=asked))
            self.assertFalse(vps.env.get("HQ_URL"))

    # Après une première bascule en échec, le .env garde le profil de Node : Rails se déploie quand même.
    def test_a_failed_first_switch_does_not_hold_back_the_deployments_of_rails(self):
        vps = Vps(KEYS, fails=lambda state: state["COMPOSE_PROFILES"] == "node")
        self.assertIn("ÉCHEC", vps.deploy("node"))
        self.assertRegex(vps.deploy("", revision="suivante"), "servie par rails")
        self.assertState(vps, RAILS, APP_REVISION="suivante")
        self.assertEqual(vps.containers["rails"][1], "lnclass-app:suivante")

    def test_a_failed_switch_leaves_no_node_running(self):
        vps = Vps(KEYS, sick=["node"])
        vps.deploy("node")
        self.assertIsNotNone(vps.containers["node"])
        vps.deploy()
        self.assertIsNone(vps.containers["node"])

    # L'image, le rôle ou les clés de Node en panne : la route part sans son profil.
    def test_a_broken_node_never_holds_back_the_return_to_rails(self):
        for before in (SERVED, RAILS_OFF):
            for broken in (False, True):
                vps = Vps(before, sick=["node"], fails=lambda state: broken and state["COMPOSE_PROFILES"] == "node")
                message = vps.deploy("rails")
                self.assertEqual(vps.applied[-1]["SERVED_BY"], "rails", message)
                self.check(vps, before)
                if broken:
                    # Node est peut-être encore là, avec ses tâches : Rails sert, sans les reprendre.
                    self.assertIn("tâches programmées à vérifier : Node ne s'est pas arrêté", message)
                    self.assertNotIn("sans tâches", message)
                    vps.containers["node"] = None
                    vps.deploy("rails")
                self.assertState(vps, RAILS, RAILS_REPLICAS="")

    def test_a_sick_rails_does_not_take_the_route_from_a_healthy_node(self):
        vps = Vps(SERVED, sick=["rails"])
        self.assertIn("Node sert toujours", vps.deploy("rails"))
        self.assertEqual([(s["SERVED_BY"], s["NODE_JOBS"]) for s in vps.sent], [("node", "1")])

    def test_a_new_revision_migrates_before_node_changes(self):
        for before in (SERVED, RAILS_OFF):
            vps = Vps(before)
            vps.deploy(revision="suivante")
            self.assertEqual([(s["APP_REVISION"], s["NODE_REVISION"]) for s in vps.sent],
                             [("suivante", "neuve"), ("suivante", "suivante")])
            self.assertState(vps, NODE, RAILS_REPLICAS=before.get("RAILS_REPLICAS", ""))
            self.check(vps, before)

            vps = Vps(before, fails=lambda state: state["APP_REVISION"] == "suivante")
            self.assertIn("ÉCHEC", vps.deploy(revision="suivante"))
            self.assertTrue(vps.containers["node"][1].endswith(":neuve"))
        vps = Vps(SERVED, sick=["rails:suivante"])
        self.assertIn("Node garde l'adresse, dans sa version précédente", vps.deploy(revision="suivante"))
        self.assertTrue(vps.containers["node"][1].endswith(":neuve"))

    def test_a_sick_new_node_gives_its_place_back_to_the_previous_one(self):
        vps = Vps(RAILS_OFF, sick=["node:suivante"])
        self.assertIn("version précédente de Node remise", vps.deploy(revision="suivante"))
        self.assertTrue(vps.containers["node"][1].endswith(":neuve"))
        self.assertState(vps, NODE, RAILS_REPLICAS="0")

    # À la fin, le côté qui a l'adresse a un conteneur sain, et un seul côté a les tâches programmées.
    def assertServed(self, vps, side, message):
        self.assertIn({"rails": "Rails sert", "node": "Node sert"}[side], message)
        self.assertEqual(vps.applied[-1]["SERVED_BY"], side, message)
        self.assertEqual(vps.env["SERVED_BY"], side)
        self.assertTrue(deployer.healthy(vps.hostinger("/docker/lnclass/containers"), side), message)
        self.assertEqual([name for name, busy in vps.jobs.items() if busy], [side], message)
        self.assertFalse(vps.both)

    WRONG = {"LNCLASS_NODE_PRIMARY_KEY": "fausse"}

    def broken(self, before):
        new = lambda state: state["COMPOSE_PROFILES"] == "node" and state["NODE_REPLICAS"] == "1"
        return {
            "node-role de la nouvelle version": (Vps(before, fails=lambda s: new(s) and s["NODE_REVISION"] == "suivante"), "suivante", {}),
            "clé fausse": (Vps(before, fails=lambda s: new(s) and s["NODE_PRIMARY_KEY"] == "fausse"), "neuve", self.WRONG),
            "clé fausse, nouvelle version": (Vps(before, fails=lambda s: new(s) and s["NODE_PRIMARY_KEY"] == "fausse"), "suivante", self.WRONG),
            "compose": (Vps(before, fails=lambda s: new(s) and s["compose"] == "nouveau"), "neuve", {}),
            "avant-node de la nouvelle version": (Vps(before, fails=lambda s: new(s) and s["APP_REVISION"] == "suivante"), "suivante", {}),
        }

    def test_a_failed_deployment_puts_the_previous_node_back(self):
        for before in (RAILS_OFF, SERVED):
            for name, (vps, revision, changes) in self.broken({**before, "APP_REVISION": "neuve"}).items():
                with self.subTest(name, rails=before.get("RAILS_REPLICAS")):
                    vps.file = "nouveau"
                    self.assertServed(vps, "node", vps.deploy(revision=revision, **changes))
                    self.assertState(vps, NODE, NODE_REVISION="neuve", APP_REVISION="neuve", NODE_PRIMARY_KEY="x",
                                     RAILS_REPLICAS=before.get("RAILS_REPLICAS", ""))
                    self.assertEqual(vps.compose, "services: {}")
                    # Le déploiement suivant repart de là.
                    vps.fails = lambda _state: False
                    self.assertRegex(vps.deploy(revision="corrigee"), "servie par node")
                    self.check(vps, SERVED)

    def test_rails_takes_the_route_when_the_previous_node_does_not_come_back(self):
        for before in (RAILS_OFF, SERVED):
            for name, (vps, revision, changes) in self.broken({**before, "APP_REVISION": "neuve"}).items():
                with self.subTest(name, rails=before.get("RAILS_REPLICAS")):
                    vps.file, first = "nouveau", vps.fails
                    # Une fois tombé, Node ne repart plus.
                    down = []
                    def fails(state):
                        if first(state):
                            down.append(state)
                        if down:
                            vps.containers["node"], vps.jobs["node"] = None, False
                        return bool(down) and state["COMPOSE_PROFILES"] == "node"
                    vps.fails = fails
                    self.assertServed(vps, "rails", vps.deploy(revision=revision, **changes))
                    self.assertState(vps, RAILS, RAILS_REPLICAS="", APP_REVISION="neuve")
                    # L'adresse ne part qu'une fois Rails sain.
                    self.assertIsNotNone(next(s for s in reversed(vps.applied) if s["SERVED_BY"] == "node")["containers"]["rails"])

    def test_a_node_sick_in_both_versions_leaves_the_route_to_rails(self):
        for revision in ("neuve", "suivante"):
            vps = Vps(RAILS_OFF, sick=["node"])
            self.assertServed(vps, "rails", vps.deploy(revision=revision))
            self.assertIsNone(vps.containers["node"])

    def test_the_route_stays_where_it_is_when_nobody_becomes_healthy(self):
        vps = Vps(RAILS_OFF, sick=["node", "rails"])
        self.assertIn("personne ne sert", vps.deploy(revision="suivante"))
        self.assertEqual({s["SERVED_BY"] for s in vps.sent}, {"node"})

    # Les tâches passent à Node au dernier envoi, qui le remplace : Rails, encore allumé, reprend l'adresse.
    def test_a_first_switch_that_fails_after_the_route_returns_to_rails(self):
        for setting in (("SERVED_BY", "node"), ("RAILS_JOBS", "off"), ("NODE_JOBS", "1")):
            vps = Vps(KEYS, fails=lambda state: state["COMPOSE_PROFILES"] == "node" and state[setting[0]] == setting[1])
            self.assertServed(vps, "rails", vps.deploy("node"))
            self.assertState(vps, RAILS, APP_REVISION="neuve")

    def test_leaving_the_maintenance_with_a_broken_node_puts_the_previous_one_back(self):
        vps = Vps(RAILS_OFF)
        vps.deploy(APP_REPLICAS="0")
        vps.fails = lambda state: state["NODE_REVISION"] == "suivante"
        self.assertServed(vps, "node", vps.deploy(revision="suivante", APP_REPLICAS="1"))
        self.assertState(vps, NODE, NODE_REVISION="neuve", APP_REPLICAS="1")

    # Le retour à Rails ne lit pas les clés de Node : une clé fausse ne coupe pas le Node qui sert.
    def test_a_return_to_rails_does_not_touch_the_keys_of_node(self):
        vps = Vps(RAILS_OFF, sick=["rails"])
        self.assertIn("Node sert toujours", vps.deploy("rails", **self.WRONG))
        self.assertEqual({s["NODE_PRIMARY_KEY"] for s in vps.sent}, {"x"})

    def test_a_return_to_rails_that_loses_node_puts_it_back(self):
        vps = Vps(RAILS_OFF, sick=["rails"], fails=lambda s: s["compose"] == "nouveau" and s["COMPOSE_PROFILES"] == "node")
        vps.file = "nouveau"
        self.assertServed(vps, "node", vps.deploy("rails"))

    # Node perdu au premier envoi, puis une coupure : Caddy vise encore Node, même si l'envoi demandait Rails.
    def test_a_return_to_rails_cut_after_losing_node_still_gives_the_route_to_rails(self):
        for revision in ("neuve", "suivante"):
            count = iter(range(99))
            vps = Vps({**SERVED, "APP_REVISION": "neuve"},
                      fails=lambda s: next(count) == 1 or (s["COMPOSE_PROFILES"] == "node" and s["NODE_REPLICAS"] == "1" and s["compose"] == "nouveau"))
            vps.file = "nouveau"
            message = vps.deploy("rails", revision=revision)
            self.assertIn("ÉCHEC", message)
            self.assertServed(vps, "rails", message)
            self.assertIsNone(vps.containers["node"])

    def test_the_new_rails_serves_when_neither_the_previous_one_nor_node_does(self):
        for before in (SERVED, RAILS_OFF):
            vps = Vps({**before, "APP_REVISION": "neuve"}, sick=["rails:neuve", "node:neuve"],
                      fails=lambda s: s["NODE_REVISION"] == "suivante" and s["COMPOSE_PROFILES"] == "node" and s["NODE_REPLICAS"] == "1")
            self.assertServed(vps, "rails", vps.deploy(revision="suivante"))
            self.assertState(vps, RAILS, APP_REVISION="suivante", RAILS_REPLICAS="")

    # Rails de nouveau arrêté n'a plus de tâches ; Node les avait rendues : personne ne les a, et c'est dit.
    def test_scheduled_tasks_without_an_owner_are_said(self):
        def lost(state):
            if state["RAILS_JOBS"] == "on" and state["RAILS_REPLICAS"] != "0":
                vps.containers["node"], vps.jobs["node"] = None, False
                return True
        vps = Vps({**RAILS_OFF, "APP_REVISION": "neuve"}, fails=lost)
        message = vps.deploy("rails")
        self.assertIn("Node sert, sans tâches programmées, relancer avec SERVED_BY=node", message)
        self.assertState(vps, NODE, RAILS_REPLICAS="0", RAILS_JOBS="off", NODE_JOBS="0")
        self.assertFalse(vps.both)

        # Le dernier envoi du retour, dit en échec : l'adresse est à Rails, Node est parti, les tâches ont peut-être suivi.
        vps = Vps(SERVED, fails=lambda state: state["RAILS_JOBS"] == "on")
        self.assertIn("tâches programmées à vérifier, relancer avec SERVED_BY=rails", vps.deploy("rails"))
        self.assertEqual([side for side, busy in vps.jobs.items() if busy], [])

    # Un envoi dit en échec a pu retirer les tâches à Rails : le dernier envoi réussi ne suffit pas à les lui prêter.
    def test_scheduled_tasks_of_a_failed_send_are_to_be_checked(self):
        def half(state):
            if state["RAILS_JOBS"] == "off":
                vps.jobs["rails"] = False
                return True
        vps = Vps({**SERVED, "RAILS_JOBS": "on", "NODE_JOBS": "0"}, fails=half)
        message = vps.deploy("node")
        self.assertEqual([side for side, busy in vps.jobs.items() if busy], [])
        self.assertIn("Node sert, tâches programmées à vérifier, relancer avec SERVED_BY=node", message)

    def test_a_first_switch_with_a_wrong_key_puts_the_previous_keys_back(self):
        wrong = lambda s: s["COMPOSE_PROFILES"] == "node" and s["NODE_REPLICAS"] == "1" and s.get("NODE_PRIMARY_KEY") == "fausse"
        for before in (KEYS, {}):
            for revision in ("ancienne", "neuve"):
                vps = Vps(before, fails=wrong)
                vps.file, rails = "nouveau", vps.containers["rails"]
                keys = {"LNCLASS_" + name: "x" for name in KEYS}
                message = vps.deploy("node", revision=revision, **{**keys, **self.WRONG})
                self.assertRegex(message, "ÉCHEC.*clés précédentes de Node remises")
                self.assertEqual({name: vps.env.get(name) for name in KEYS}, {name: before.get(name) for name in KEYS})
                self.assertEqual((vps.sent[-1]["COMPOSE_PROFILES"], vps.compose), ("", "services: {}"))
                self.assertEqual((vps.containers["rails"], vps.jobs["rails"]), (rails, True))
                self.assertRegex(vps.deploy(revision="corrigee"), "servie par rails")
                self.assertState(vps, RAILS)

    def test_a_change_of_keys_never_restarts_rails(self):
        for before, target in ((KEYS, "node"), (KEYS, "rails"), (SERVED, "node")):
            for wrong in (False, True):
                vps = Vps(before)
                vps.deploy()
                vps.fails, vps.rails_restarts = lambda s: wrong and s["NODE_PRIMARY_KEY"] == "autre", 0
                # Le reste de la bascule change RAILS_JOBS, qui redémarre Rails : la clé seule, ici.
                vps.sick = ["node"] if before is KEYS else []
                message = vps.deploy(target, LNCLASS_NODE_PRIMARY_KEY="autre")
                self.assertEqual(vps.rails_restarts, 0, message)

    # Une nouvelle version de Rails choisie avec Node, qui ne devient jamais saine : Rails a l'adresse, et ne répond pas.
    def test_a_sick_rails_that_has_the_route_is_never_said_to_serve(self):
        vps = Vps({**KEYS, "APP_REVISION": "neuve"}, sick=["rails:suivante"])
        message = vps.deploy("node", revision="suivante")
        self.assertIn("personne ne sert : Rails a l'adresse mais n'est pas sain", message)
        self.assertNotIn("Rails sert", message)
        # Les clés remises ne disent rien de la santé de Rails, le retour non plus.
        vps = Vps(KEYS, sick=["rails"], fails=lambda state: state["COMPOSE_PROFILES"] == "node")
        message = vps.deploy("node", **self.WRONG)
        self.assertRegex(message, "clés précédentes de Node remises, personne ne sert")
        self.assertNotIn("Rails sert", message)
        vps = Vps({**SERVED, **RAILS, "NODE_REPLICAS": "1", "RAILS_JOBS": "off"}, sick=["rails"],
                  fails=lambda state: state["NODE_REPLICAS"] == "0")
        message = vps.deploy("rails")
        self.assertIn("personne ne sert", message)
        self.assertNotIn("Rails sert", message)

    # Hostinger ne répond plus : l'échec d'origine reste dit, et rien n'est affirmé de Rails.
    def test_an_unknown_health_of_rails_is_said_and_never_hides_the_failure(self):
        for down, changes in ((True, {}), (True, self.WRONG), ("illisible", {}), ("illisible", self.WRONG)):
            vps = Vps(KEYS, fails=lambda state: state["COMPOSE_PROFILES"] == "node")
            vps.down = down
            message = vps.deploy("node", **changes)
            self.assertRegex(message, "^Hostinger: action en ÉCHEC.*Rails a l'adresse, sa santé est inconnue")
            self.assertNotRegex(message, "Rails sert|personne ne sert")

    # L'envoi en échec avait déjà remplacé Rails : la remise des clés ne le ramène pas à la version d'avant.
    def test_putting_the_keys_back_keeps_the_rails_that_runs(self):
        def wrong(state):
            if state["COMPOSE_PROFILES"] == "node":
                vps.containers["rails"] = ("lnclass-app-1", "lnclass-app:" + state["APP_REVISION"])
                return True
        vps = Vps(KEYS, fails=wrong)
        vps.deploy("node", **self.WRONG)
        self.assertState(vps, KEYS, APP_REVISION="neuve", SERVED_BY="rails")

    def test_keys_that_could_not_be_put_back_are_said(self):
        vps = Vps(KEYS, fails=lambda _state: True)
        message = vps.deploy("node", **self.WRONG)
        self.assertRegex(message, "^Hostinger: action en ÉCHEC.*clés précédentes de Node n'ont pas été remises")
        self.assertNotIn("fausse", message)
        self.assertEqual({s["SERVED_BY"] for s in vps.sent}, {"rails"})

    def test_rails_stops_last_and_stays_stopped(self):
        vps = Vps(SERVED)
        self.assertIn("Rails arrêté", vps.deploy(rails="0"))
        self.assertEqual([s["RAILS_REPLICAS"] for s in vps.sent], ["", "0"])
        self.assertState(vps, NODE)
        self.assertEqual([side for side, container in vps.containers.items() if container], ["node"])
        self.check(vps, SERVED)
        for again in ("", "0"):
            vps.deploy(rails=again)
            self.assertEqual([s["RAILS_REPLICAS"] for s in vps.sent], ["0"])

    def test_rails_is_never_stopped_when_node_does_not_serve_alone_and_healthy(self):
        halfway = {**SERVED, "NODE_JOBS": "0"}
        for before, target, sick, changes, reason in (
                (KEYS, "", (), {}, "Rails sert la production"),
                (KEYS, "rails", (), {}, "Rails sert la production"),
                (SERVED, "rails", (), {}, "Rails sert la production"),
                (KEYS, "node", (), {}, "n'est pas finie"),
                (halfway, "node", (), {}, "n'est pas finie"),
                (SERVED, "node", (), {"APP_REPLICAS": "0"}, "maintenance"),
                (SERVED, "node", ("node",), {}, "Node n'est pas sain"),
                ({**SERVED, "NODE_REVISION": ""}, "node", (), {}, "Node n'est pas sain")):
            vps = Vps(before, sick=sick)
            message = vps.deploy(target, rails="0", **changes)
            self.assertIn("arrêt de Rails refusé, rien envoyé", message)
            self.assertIn(reason, message)
            self.assertEqual(vps.sent, [])

    def test_a_setting_left_behind_never_stops_the_rails_that_serves(self):
        for before in ({**KEYS, "RAILS_REPLICAS": "0"}, {**RAILS_OFF, "NODE_JOBS": "0"}):
            for target in ("", "rails", "node"):
                vps = Vps(before)
                vps.deploy(target)
                self.assertEqual(vps.env["RAILS_REPLICAS"], "", (before, target))

    def test_rails_starts_again_beside_node(self):
        vps = Vps(RAILS_OFF)
        vps.deploy(rails="1")
        self.assertState(vps, NODE, RAILS_REPLICAS="")
        vps = Vps(RAILS_OFF, sick=["rails"])
        self.assertIn("Rails n'a pas redémarré", vps.deploy(rails="1"))
        self.assertEqual(set(vps.route()), {"node"})

    def test_the_return_starts_rails_then_moves_the_jobs_then_the_route(self):
        vps = Vps(RAILS_OFF)
        vps.deploy("rails", revision="suivante")
        self.assertEqual([(s["SERVED_BY"], s["RAILS_JOBS"], s["NODE_JOBS"], s["NODE_REPLICAS"]) for s in vps.sent],
                         [("node", "off", "1", "1"), ("node", "off", "0", "1"), ("node", "on", "0", "1"),
                          ("rails", "on", "0", "1"), ("rails", "on", "0", "0"), ("rails", "on", "0", "0")])
        self.assertEqual({(s["RAILS_REPLICAS"], s["APP_REVISION"], s["NODE_REVISION"]) for s in vps.sent}, {("", "suivante", "neuve")})
        self.assertState(vps, RAILS)
        self.check(vps, RAILS_OFF)

    def test_the_return_stops_with_node_serving_when_rails_does_not_become_healthy(self):
        vps = Vps(RAILS_OFF, sick=["rails"])
        self.assertIn("Node sert toujours", vps.deploy("rails"))
        self.assertEqual([(s["SERVED_BY"], s["NODE_JOBS"]) for s in vps.sent], [("node", "1")])
        vps = Vps(RAILS_OFF, fails=lambda state: True)
        self.assertIn("ÉCHEC", vps.deploy("rails"))
        self.assertEqual({s["SERVED_BY"] for s in vps.sent}, {"node"})

    def test_an_interruption_anywhere_ends_on_either_side(self):
        for before, target, rails in ((KEYS, "node", ""), (SERVED, "rails", ""), (RAILS_OFF, "rails", ""), (SERVED, "node", "0")):
            whole = Vps(before)
            whole.deploy(target, rails)
            for stop in range(len(whole.sent)):
                for after in ("rails", "node"):
                    count = iter(range(99))
                    vps = Vps(before, fails=lambda _state: next(count) >= stop)
                    vps.deploy(target, rails)
                    self.check(vps, before)
                    applied = (vps.applied or [before])[-1]
                    vps.fails = lambda _state: False
                    message = vps.deploy(after)
                    self.assertRegex(message, f"servie par {after} en", (target, stop))
                    self.assertState(vps, deployer.SERVING[after])
                    self.check(vps, applied)

    def test_maintenance_stops_node_too_and_ends_as_it_began(self):
        for before in (SERVED, RAILS_OFF):
            vps = Vps(before)
            vps.deploy(APP_REPLICAS="0")
            self.assertEqual({s["NODE_REPLICAS"] for s in vps.sent}, {"0"})
            self.assertEqual(set(vps.containers.values()), {None})
            vps.deploy(APP_REPLICAS="1", revision="suivante")
            self.assertState(vps, NODE, RAILS_REPLICAS=before.get("RAILS_REPLICAS", ""), NODE_REVISION="suivante")
            # Rails, quand il tourne, a migré la base avant que Node reparte.
            self.assertEqual([s["NODE_REPLICAS"] for s in vps.sent], ["0", "1"])

    def test_a_dry_run_shows_the_whole_way(self):
        for before, target in ((KEYS, "node"), (RAILS_OFF, "rails")):
            real, dry = Vps(before), Vps(before, sick=["rails", "node"])
            real.deploy(target)
            dry.deploy(target, dry=True)
            self.assertEqual(dry.sent, real.sent)


# Ce que la dernière ligne annonce est vérifié, et un Rails sain n'est jamais arrêté pour un Node qui ne l'est pas.
class ClaimsTest(unittest.TestCase):
    def test_a_rails_started_beside_a_broken_node_is_kept_until_node_is_healthy(self):
        vps = Vps({**RAILS_OFF, "APP_REVISION": "neuve"}, sick=["node:neuve"])
        self.assertIn("Rails sert", vps.deploy("node", "1", "neuve"))
        started = next(i for i, state in enumerate(vps.applied) if state["containers"]["rails"])
        self.assertTrue(all(state["containers"]["rails"] for state in vps.applied[started:]))
        self.assertEqual(vps.env["SERVED_BY"], "rails")

    def test_a_rails_that_was_stopped_stops_again_once_the_previous_node_is_healthy(self):
        vps = Vps({**RAILS_OFF, "APP_REVISION": "neuve"}, sick=["node:suivante"])
        self.assertIn("Node sert", vps.deploy("node", "1", "suivante"))
        self.assertIsNone(vps.containers["rails"])
        self.assertEqual((vps.env["RAILS_REPLICAS"], vps.env["NODE_REVISION"]), ("0", "neuve"))

    def test_node_is_said_to_serve_only_when_it_is_healthy(self):
        vps = Vps({**SERVED, "APP_REVISION": "neuve"}, sick=["node:neuve", "rails:suivante"])
        self.assertNotIn("Node sert toujours", vps.deploy("node", revision="suivante"))
        vps = Vps(RAILS_OFF, sick=["rails"])
        self.assertIn("Node sert toujours", vps.deploy("rails"))

    def test_a_return_to_an_unhealthy_rails_is_not_a_success(self):
        vps = Vps({**SERVED, "APP_REVISION": "neuve"}, sick=["rails:suivante"])
        said = vps.deploy("rails", revision="suivante")
        self.assertIn("rails refusé, son conteneur n'est pas sain", said)
        self.assertNotIn("production servie", said)

    # Le profil de Node absent, un envoi réussi laisse Node tel que l'envoi en échec l'a peut-être mis.
    def test_a_send_without_node_does_not_settle_what_node_received_before(self):
        production = deployer.Production(COMPOSE, {**SERVED, "APP_REVISION": "neuve", "APP_REPLICAS": "1"}, [], {**SERVED, "NODE_JOBS": "0"}, None)
        with mock.patch.object(deployer, "check_and_send", side_effect=[SystemExit("échec"), None, None]), \
             contextlib.redirect_stdout(io.StringIO()):
            production.try_push(NODE_JOBS="1", COMPOSE_PROFILES="node")
            production.push(NODE_JOBS="0", COMPOSE_PROFILES="")
            self.assertEqual([state["NODE_JOBS"] for state in production.unsure], ["1"])
            production.push(COMPOSE_PROFILES="node")
            self.assertEqual(production.unsure, [])


# Une coupure est un échec comme un autre, que le retour en arrière sait prendre ; pendant l'attente, on redemande.
class UnreachableTest(unittest.TestCase):
    def test_a_cut_is_a_failure_and_a_lost_answer_is_asked_again(self):
        cut = deployer.urllib.error.URLError("coupure")
        with mock.patch.object(deployer.urllib.request, "urlopen", side_effect=[cut, cut, io.BytesIO(b'{"state": "success"}')]), \
             mock.patch.object(deployer.time, "sleep"), contextlib.redirect_stdout(io.StringIO()) as output:
            with self.assertRaisesRegex(SystemExit, "injoignable"):
                deployer.hostinger("/docker")
            deployer.wait_for_action(1)
        self.assertIn("action terminée", output.getvalue())


class LengthTest(unittest.TestCase):
    # Le retour envoie le compose lu sur le VPS, tel quel.
    def test_a_content_given_is_sent_as_it_is(self):
        with mock.patch.object(deployer, "hostinger", return_value={"id": 1}) as sent, \
             mock.patch.object(deployer, "wait_for_action"), mock.patch.object(deployer.sys, "argv", ["deployer.py"]), \
             contextlib.redirect_stdout(io.StringIO()):
            deployer.check_and_send("lnclass", COMPOSE, {"MASTER_KEY": "x"}, [], "# avant\n")
        self.assertEqual(sent.call_args.args[1]["content"], "# avant\n")

    def test_a_dry_run_refuses_what_hostinger_would_refuse(self):
        env = {"MASTER_KEY": "x"}
        with mock.patch.object(deployer.sys, "argv", ["deployer.py", "--dry-run"]), \
             contextlib.redirect_stdout(io.StringIO()) as output:
            deployer.check_and_send("lnclass", COMPOSE, env, [])
            self.assertRegex(output.getvalue(), r"compose \d+ caractères, .env 15")
            with self.assertRaisesRegex(SystemExit, "8192 au plus"):
                deployer.check_and_send("lnclass", COMPOSE, {**env, "LONG": "x" * 8192}, [])


class ConstructionTest(unittest.TestCase):
    SHA = "a" * 40

    def build(self, *images, has_node=True):
        done = subprocess.CompletedProcess([], 0)
        with mock.patch.object(deployer.subprocess, "run", return_value=done), \
             mock.patch.object(deployer, "in_revision", lambda _sha, _path: has_node), \
             mock.patch.object(deployer.sys, "argv", ["deployer.py"]), \
             mock.patch.dict(os.environ, {"GH_DEPLOY_TOKEN": "jeton-fictif"}), \
             mock.patch.object(deployer, "run_once") as run, contextlib.redirect_stdout(io.StringIO()) as output:
            try:
                deployer.construction("construction.yaml", self.SHA, images)
            except SystemExit as refusal:
                print(refusal)
        self.assertNotIn("jeton-fictif", output.getvalue())
        return run.call_args.args[2] if run.called else None, output.getvalue()

    def test_every_image_asked_for_is_built(self):
        env, _ = self.build("lnclass-app", "lnclass-node")
        self.assertEqual({"APP_REVISION": self.SHA, "GH_DEPLOY_TOKEN": "jeton-fictif", "IMAGES": "lnclass-app lnclass-node"}, env)

    def test_an_older_revision_still_builds_rails(self):
        env, out = self.build("lnclass-app", "lnclass-node", has_node=False)
        self.assertEqual("lnclass-app", env["IMAGES"])
        self.assertIn("révision antérieure à lnclass-node", out)

    def test_nothing_left_to_build_is_a_failure(self):
        env, out = self.build("lnclass-node", has_node=False)
        self.assertIsNone(env)
        self.assertIn("aucune image à construire", out)


class RunOnceTest(unittest.TestCase):
    ENV = {"APP_REVISION": "a" * 40, "IMAGES": "lnclass-app lnclass-node", "GH_DEPLOY_TOKEN": "jeton-fictif"}

    # `on_vps`: the .env read at each turn; `logs`: a list of lines, or the exception the API raises.
    def follow(self, on_vps, logs):
        calls, found = [], iter([None, *on_vps])

        def api(path, *_, method="GET", **__):
            calls.append((method, path))
            if path.endswith("/logs"):
                if isinstance(logs, BaseException):
                    raise logs
                return [{"entries": [{"line": line} for line in logs]}]
            return {}

        kept = {number: signal.getsignal(number) for number in (signal.SIGINT, signal.SIGTERM)}
        try:
            with mock.patch.object(deployer, "vps_env", lambda _p: next(found)), \
                 mock.patch.object(deployer, "hostinger", api), mock.patch.object(deployer, "send"), \
                 mock.patch.object(deployer.time, "sleep"), contextlib.redirect_stdout(io.StringIO()):
                deployer.run_once("lnclass-construction", "c.yaml", self.ENV, "CONSTRUCTION OK", "CONSTRUCTION ECHEC", 3600)
            ended = None
        except BaseException as error:
            ended = error
        finally:
            for number, handler in kept.items():
                signal.signal(number, handler)
        return ended, ("DELETE", "/docker/lnclass-construction/down") in calls

    def test_a_finished_build_is_deleted(self):
        ended, deleted = self.follow([self.ENV, self.ENV], [f"CONSTRUCTION OK {self.ENV['IMAGES']} {'a' * 40}"])
        self.assertEqual((None, True), (ended, deleted))

    def test_the_build_of_another_list_of_images_is_not_ours(self):
        other = {**self.ENV, "IMAGES": "lnclass-app"}
        ended, deleted = self.follow([other, other], [f"CONSTRUCTION OK lnclass-app {'a' * 40}"])
        self.assertRegex(str(ended), "remplacé")
        self.assertFalse(deleted)

    def test_an_error_or_a_cancelled_run_leaves_no_token_on_the_server(self):
        for error in (OSError("coupure"), KeyboardInterrupt()):
            with self.subTest(type(error).__name__):
                self.assertEqual((error, True), self.follow([self.ENV, self.ENV], error))

    def test_a_failed_build_is_deleted_and_ends_red(self):
        ended, deleted = self.follow([self.ENV, self.ENV], ["CONSTRUCTION ECHEC"])
        self.assertRegex(str(ended), "CONSTRUCTION ECHEC")
        self.assertTrue(deleted)


# The command of construction.yaml, played with a docker, a curl and an apk that only note what they are asked.
class ConstructionCommandTest(unittest.TestCase):
    SHA = "b" * 40

    def play(self, images, present="", refused=""):
        text = pathlib.Path(COMPOSE).with_name("construction.yaml").read_text(encoding="utf-8")
        command = " ".join(line.strip() for line in text.split("- >-\n", 1)[1].splitlines()).replace("$$", "$")
        with tempfile.TemporaryDirectory() as root:
            tools = os.path.join(root, "bin")
            os.makedirs(tools)
            command = command.replace("/src", root + "/src").replace("/tmp/source.tgz", root + "/source.tgz")
            docker = (f'echo "docker $*" >> {root}/calls; case "$1 $2" in "image inspect") [ "$3" = "{present}" ];; '
                      f'*) case "$*" in *"-t {refused or "aucune"}:"*) exit 1;; esac;; esac')
            tar = f"tar czf {root}/source.tgz -C {root} src"
            for name, body in {"docker": docker, "apk": ":", "curl": f"cat > /dev/null; echo curl >> {root}/calls; {tar}"}.items():
                with open(os.path.join(tools, name), "w") as file:
                    file.write(f"#!/bin/sh\n{body}\n")
                os.chmod(file.name, 0o755)
            done = subprocess.run(["sh", "-c", command], capture_output=True, text=True, env={
                "PATH": f"{tools}:{os.environ['PATH']}", "APP_REVISION": self.SHA, "IMAGES": images, "GH_DEPLOY_TOKEN": "jeton-fictif"})
            with open(os.path.join(root, "calls")) as calls:
                made = calls.read().splitlines()
        self.assertNotIn("jeton-fictif", done.stdout + "".join(made))
        return done, [line for line in made if "build" in line], made.count("curl")

    def test_each_image_is_built_from_its_own_file_with_one_download(self):
        done, builds, downloads = self.play("lnclass-app lnclass-node lnclass-node-repetition")
        self.assertEqual(f"CONSTRUCTION OK lnclass-app lnclass-node lnclass-node-repetition {self.SHA}", done.stdout.splitlines()[-1])
        self.assertEqual(1, downloads)
        self.assertEqual([
            f"docker build --progress=plain -t lnclass-app:{self.SHA} -f Dockerfile .",
            f"docker build --progress=plain -t lnclass-node:{self.SHA} -f js/apps/lnclass/Dockerfile .",
            f"docker build --progress=plain -t lnclass-node-repetition:{self.SHA} -f js/trial/rehearsal/Dockerfile "
            f"--build-arg NODE_IMAGE=lnclass-node:{self.SHA} ."], builds)

    def test_an_image_already_there_is_not_built_again(self):
        done, builds, downloads = self.play("lnclass-app", present=f"lnclass-app:{self.SHA}")
        self.assertEqual((0, [], 0), (done.returncode, builds, downloads))

    def test_a_refused_build_never_says_ok(self):
        done, _, _ = self.play("lnclass-app lnclass-node", refused="lnclass-node")
        self.assertNotEqual(0, done.returncode)
        self.assertNotIn("CONSTRUCTION OK", done.stdout)
        self.assertEqual("CONSTRUCTION ECHEC", done.stdout.splitlines()[-1])


class WithoutCommentsTest(unittest.TestCase):
    def test_only_full_comment_lines_go(self):
        self.assertEqual(deployer.without_comments("# un\na: 1 # deux\n  # trois\n  #!/bin/sh\nb: '#4'\n"), "a: 1 # deux\n  #!/bin/sh\nb: '#4'\n")


if __name__ == "__main__":
    unittest.main()

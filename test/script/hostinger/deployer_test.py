# Tests of script/hostinger/deployer.py (pure helpers, and the production on a simulated VPS). Run: python3 -I test/script/hostinger/deployer_test.py
import contextlib, importlib.util, io, os, pathlib, unittest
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


RAILS, NODE = deployer.SERVING["rails"], deployer.SERVING["node"]


KEYS = {name: "x" for name in deployer.NODE_SECRETS}
SERVED = {**KEYS, **NODE, "NODE_REVISION": "neuve"}
RAILS_OFF = {**SERVED, "RAILS_REPLICAS": "0"}


# Le VPS simulé : ses conteneurs suivent le dernier envoi réussi ; un envoi refusé ne change que son .env.
class Vps:
    def __init__(self, env, sick=(), fails=lambda _state: False):
        self.env = {"APP_REVISION": "ancienne", "APP_REPLICAS": "1", **RAILS, **env}
        self.sick, self.fails, self.sent, self.applied, self.containers = sick, fails, [], [], {}
        self.jobs, self.both = {}, False
        self.up(self.env)

    def up(self, state):
        rails = state["APP_REPLICAS"] != "0" and state.get("RAILS_REPLICAS") != "0"
        self.containers["rails"] = ("lnclass-app-1", "lnclass-app:" + state["APP_REVISION"]) if rails else None
        self.jobs["rails"] = rails and state["RAILS_JOBS"] == "on"
        # Un service dont le profil est absent est laissé tel quel.
        if state["COMPOSE_PROFILES"] == "node":
            node = ("lnclass-node-1", "ghcr.io/x/lnclass-node:" + state.get("NODE_REVISION", "absente"))
            self.containers["node"] = node if state["NODE_REPLICAS"] == "1" else None
            self.jobs["node"] = bool(self.containers["node"]) and state["NODE_JOBS"] != "0"

        self.both = self.both or all(self.jobs.get(side) for side in ("rails", "node"))

    def receive(self, _project, _path, state, _sites):
        self.env = dict(state)
        self.sent.append(dict(state))
        if self.fails(state):
            raise SystemExit("Hostinger: action en ÉCHEC")
        self.up(state)
        self.applied.append({**state, "containers": dict(self.containers)})

    def list(self, _path):
        return [{"name": name, "image": image, "state": "running",
                 "health": "unhealthy" if side in self.sick or f"{side}:{image.split(':')[-1]}" in self.sick else "healthy"}
                for side, (name, image) in ((side, c) for side, c in self.containers.items() if c)]

    def deploy(self, target="", rails="", revision="neuve", dry=False, **changes):
        self.sent, self.applied = [], []
        env = {**self.env, **changes, "APP_REVISION": revision}
        with mock.patch.dict(os.environ, {"SERVED_BY": target, "RAILS_REPLICAS": rails}), \
             mock.patch.object(deployer, "check_and_send", self.receive), \
             mock.patch.object(deployer.sys, "argv", ["deployer.py"] + ["--dry-run"] * dry), \
             mock.patch.object(deployer, "image_published", lambda _revision: True), \
             mock.patch.object(deployer, "wait_until", lambda ready, _timeout: ready()), \
             mock.patch.object(deployer, "hostinger", self.list), contextlib.redirect_stdout(io.StringIO()) as output:
            try:
                deployer.serve_production("compose.yaml", env, [], self.env["APP_REVISION"])
            except SystemExit as refusal:
                return str(refusal)
        return output.getvalue()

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
        for sick in ("node", "rails"):
            vps = Vps(KEYS, sick=[sick])
            self.assertIn("Rails sert toujours", vps.deploy("node"))
            self.assertEqual([(s["SERVED_BY"], s["NODE_JOBS"]) for s in vps.sent], [("rails", "0")])

    def test_an_unknown_side_or_setting_is_refused(self):
        for asked in (("python", ""), ("node", "2"), ("", "off")):
            vps = Vps(RAILS_OFF)
            self.assertIn("attendu", vps.deploy(*asked))
            self.assertEqual(vps.sent, [])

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
                    self.assertIn("Node ne s'est pas arrêté", message)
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
        self.assertIn("Node sert toujours, dans sa version précédente", vps.deploy(revision="suivante"))
        self.assertTrue(vps.containers["node"][1].endswith(":neuve"))

    def test_a_sick_new_node_gives_its_place_back_to_the_previous_one(self):
        vps = Vps(RAILS_OFF, sick=["node:suivante"])
        self.assertIn("version précédente de Node remise", vps.deploy(revision="suivante"))
        self.assertTrue(vps.containers["node"][1].endswith(":neuve"))
        self.assertState(vps, NODE, RAILS_REPLICAS="0")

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


class LengthTest(unittest.TestCase):
    def test_a_dry_run_refuses_what_hostinger_would_refuse(self):
        compose = str(path.parents[2] / "deploy" / "hostinger" / "compose.yaml")
        env = {"MASTER_KEY": "x"}
        with mock.patch.object(deployer.sys, "argv", ["deployer.py", "--dry-run"]), \
             contextlib.redirect_stdout(io.StringIO()) as output:
            deployer.check_and_send("lnclass", compose, env, [])
            self.assertRegex(output.getvalue(), r"compose \d+ caractères, .env 15")
            with self.assertRaisesRegex(SystemExit, "8192 au plus"):
                deployer.check_and_send("lnclass", compose, {**env, "LONG": "x" * 8192}, [])


class WithoutCommentsTest(unittest.TestCase):
    def test_only_full_comment_lines_go(self):
        self.assertEqual(deployer.without_comments("# un\na: 1 # deux\n  # trois\n  #!/bin/sh\nb: '#4'\n"), "a: 1 # deux\n  #!/bin/sh\nb: '#4'\n")


if __name__ == "__main__":
    unittest.main()

# Tests of script/hostinger/deployer.py (pure helpers). Run: python3 -I test/script/hostinger/deployer_test.py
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


class StepsTest(unittest.TestCase):
    def walk(self, env, target):
        states = [{**RAILS, **env}, *deployer.steps(env, target)]
        self.assertEqual(states[-1], deployer.SERVING[target])
        return states

    def test_nothing_set_is_rails_in_one_deployment(self):
        self.assertEqual(deployer.steps({}, "rails"), [RAILS])
        self.assertEqual(deployer.steps(NODE, "node"), [NODE])

    def test_jobs_stop_on_one_side_before_they_start_on_the_other(self):
        for env, target in (({}, "node"), (NODE, "rails")):
            states = self.walk(env, target)
            for before, after in zip(states, states[1:]):
                for state in (before, after):
                    self.assertFalse(state["RAILS_JOBS"] == "on" and state["NODE_JOBS"] != "0", state)
                # The two containers change side by side: never in the same deployment.
                self.assertFalse(before["RAILS_JOBS"] != after["RAILS_JOBS"] and before["NODE_JOBS"] != after["NODE_JOBS"])

    def test_node_runs_before_the_route_and_leaves_after_it(self):
        there, back = self.walk({}, "node"), self.walk(NODE, "rails")
        self.assertEqual((there[1]["SERVED_BY"], there[1]["NODE_REPLICAS"]), ("rails", "1"))
        self.assertEqual((back[1]["SERVED_BY"], back[1]["NODE_REPLICAS"]), ("rails", "1"))

    def test_an_interrupted_switch_ends_on_either_side(self):
        for middle in deployer.steps({}, "node") + deployer.steps(NODE, "rails"):
            for target in ("rails", "node"):
                for state in self.walk(middle, target):
                    self.assertFalse(state["RAILS_JOBS"] == "on" and state["NODE_JOBS"] != "0", state)


class ServeProductionTest(unittest.TestCase):
    KEYS = {name: "x" for name in deployer.NODE_SECRETS}

    def serve(self, env, target, healthy=True):
        sent, env = [], {"APP_REVISION": "neuve", "APP_REPLICAS": "1", **env}
        send = lambda _project, _path, state, _sites: sent.append(dict(state))
        with mock.patch.dict(os.environ, {"SERVED_BY": target}), mock.patch.object(deployer, "check_and_send", send), \
             mock.patch.object(deployer, "image_published", lambda _revision: True), \
             mock.patch.object(deployer, "wait_until", lambda ready, _timeout: ready()), \
             mock.patch.object(deployer, "hostinger", lambda _path: [
                 {"name": "lnclass-node-1", "image": "ghcr.io/lnclassapp/lnclass-node:neuve", "health": "healthy" if healthy else "starting"}]), \
             contextlib.redirect_stdout(io.StringIO()) as output:
            try:
                deployer.serve_production("compose.yaml", env, [], "ancienne")
            except SystemExit as refusal:
                return sent, str(refusal)
        return sent, output.getvalue()

    def test_by_default_rails_serves_and_nothing_about_node_is_sent(self):
        sent, _ = self.serve({}, "")
        self.assertEqual([(s["SERVED_BY"], s["RAILS_JOBS"], s["COMPOSE_PROFILES"]) for s in sent], [("rails", "on", "")])
        self.assertNotIn("NODE_REVISION", sent[0])

    def test_to_node_and_back_with_the_elapsed_time(self):
        sent, output = self.serve(self.KEYS, "node")
        self.assertEqual([s["SERVED_BY"] for s in sent], ["rails", "node", "node", "node"])
        self.assertRegex(output, r"servie par node en \d+ s")
        back, output = self.serve({**self.KEYS, **NODE}, "rails")
        self.assertEqual([(s["SERVED_BY"], s["APP_REVISION"]) for s in back],
                         [("rails", "ancienne"), ("rails", "neuve"), ("rails", "neuve")])
        self.assertRegex(output, r"servie par rails en \d+ s")

    def test_node_is_refused_without_its_keys_or_its_health(self):
        sent, refusal = self.serve({}, "node")
        self.assertEqual(sent, [])
        self.assertIn("NODE_SECRET_KEY_BASE", refusal)
        sent, refusal = self.serve(self.KEYS, "node", healthy=False)
        self.assertEqual([(s["SERVED_BY"], s["NODE_JOBS"]) for s in sent], [("rails", "0")])
        self.assertIn("Rails sert toujours", refusal)

    def test_a_broken_node_never_holds_back_the_return_to_rails(self):
        sent, _ = self.serve(NODE, "rails", healthy=False)
        self.assertEqual(sent[-1]["SERVED_BY"], "rails")

    def test_maintenance_stops_node_too(self):
        sent, _ = self.serve({**self.KEYS, **NODE, "APP_REPLICAS": "0"}, "")
        self.assertEqual({s["NODE_REPLICAS"] for s in sent}, {"0"})

    def test_an_unknown_side_is_refused(self):
        self.assertEqual(self.serve({}, "python")[0], [])


class WithoutCommentsTest(unittest.TestCase):
    def test_only_full_comment_lines_go(self):
        self.assertEqual(deployer.without_comments("# un\na: 1 # deux\n  # trois\n  #!/bin/sh\nb: '#4'\n"), "a: 1 # deux\n  #!/bin/sh\nb: '#4'\n")


if __name__ == "__main__":
    unittest.main()

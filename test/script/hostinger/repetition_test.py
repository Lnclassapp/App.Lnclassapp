# Tests of script/hostinger/repetition.py against a fake Hostinger. Run: python3 -I test/script/hostinger/repetition_test.py
import contextlib, importlib.util, io, os, pathlib, re, unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("repetition", ROOT / "script" / "hostinger" / "repetition.py")
repetition = importlib.util.module_from_spec(spec)
spec.loader.exec_module(repetition)
deployer = repetition.deployer

SHA, SERVED, PROJECT = "a" * 40, "b" * 40, "lnclass-repetition"
KEYS = {name: f"cle-fictive-{name}" for name in ("RAILS_MASTER_KEY", *deployer.NODE_SECRETS)}
PRODUCTION_ENV = {"APP_REVISION": SERVED, **KEYS, "OPENROUTER_API_KEY": "fuite-ia", "VAPID_PRIVATE_KEY": "fuite-push",
                  "BUCKET_SECRET": "fuite-seau", "CLAUDE_AGENTAI_SECRET": "fuite-agent", "SCHOOL_SPACE_ENABLED": "1"}
GOOD = [f"repetition {step} OK secondes=1.0" for step in repetition.STEPS[:-1]] + ["repetition fin OK etapes=20 echecs=0"]
PRIVATE = ["Kouadioleak", "+2250707070707", "0707070707", "cle-fictive", "fuite-", "9f1c7a2e-1111-4222-8333-123456789abc"]


class Hostinger:
    """The Docker projects of a VPS, as deployer.hostinger answers for them."""

    def __init__(self, lines=GOOD, existing=None, runner="running", up="success"):
        self.projects = {"lnclass": dict(PRODUCTION_ENV), "lnclass-develop": {"APP_REVISION": SERVED}}
        if existing is not None:
            self.projects[PROJECT] = existing
        self.lines, self.runner, self.up = lines, runner, up
        self.deleted, self.sent, self.refused, self.on_logs = [], [], 0, None

    def __call__(self, path, payload=None, method="GET", missing_ok=False):
        if path.startswith("/actions/"):
            return {"state": self.up if path == "/actions/1" else "success"}
        if method == "POST":
            self.sent.append(payload)
            self.projects[payload["project_name"]] = deployer.parse_env(payload["environment"])
            return {"id": 1, "state": "started"}
        project, _, rest = path.removeprefix("/docker/").partition("/")
        if method == "DELETE":
            self.deleted.append(project)
            if self.refused:
                self.refused -= 1
                raise SystemExit("Hostinger DELETE: 500")
            self.projects.pop(project, None)
            return {"id": 2}
        if project not in self.projects:
            return None
        if rest == "containers":
            if project == PROJECT:
                return [{"name": f"{PROJECT}-runner-1", "state": self.runner}, {"name": f"{PROJECT}-db-1", "state": "running"}]
            return [{"name": f"{project}-app-1", "image": "x", "state": "running"}]
        if rest == "logs":
            if self.on_logs:
                self.on_logs()
            return [{"service": "runner", "entries": [{"line": line} for line in self.lines]}]
        return {"content": "x", "environment": "\n".join(f"{k}={deployer.quote(v)}" for k, v in self.projects[project].items())}


class Case(unittest.TestCase):
    def play(self, vps, *arguments, ahead=(), published=True, environ=None, timeout=1800):
        """Everything the run prints, its exit message included, and whether it succeeded."""
        clock, out = [0.0], io.StringIO()
        tick = lambda seconds: clock.__setitem__(0, clock[0] + seconds)
        environ = {k: v for k, v in os.environ.items() if not k.startswith("LNCLASS_")} | {"REPETITION_RUN": "77-1"} | (environ or {})
        with mock.patch.object(deployer, "hostinger", vps), mock.patch.object(deployer, "checked_revision", lambda sha, _: sha), \
             mock.patch.object(repetition, "migrations_ahead", lambda *_: list(ahead)), \
             mock.patch.object(deployer, "image_published", lambda _: published), \
             mock.patch.object(repetition.signal, "signal"), mock.patch.object(repetition, "TIMEOUT", timeout), \
             mock.patch.object(repetition.time, "sleep", tick), mock.patch.object(repetition.time, "monotonic", lambda: clock[0]), \
             mock.patch.dict(os.environ, environ, clear=True), contextlib.redirect_stdout(out):
            try:
                repetition.main(list(arguments))
                self.ok = True
            except (SystemExit, KeyboardInterrupt) as error:
                self.ok = False
                out.write(str(error))
        return out.getvalue()

    def assert_gone(self, vps):
        self.assertNotIn(PROJECT, vps.projects)
        self.assertEqual({"lnclass", "lnclass-develop"}, set(vps.projects))
        self.assertEqual({PROJECT}, set(vps.deleted))


class RehearsalTest(Case):
    def test_sends_follows_and_deletes_its_own_project_only(self):
        vps = Hostinger()
        out = self.play(vps, "repeter", SHA)
        self.assertTrue(self.ok, out)
        self.assertIn("RÉPÉTITION OK", out)
        self.assertIn("absent du VPS, vérifié", out)
        self.assertEqual([PROJECT], [p["project_name"] for p in vps.sent])
        self.assertEqual([PROJECT], vps.deleted)
        self.assert_gone(vps)

    def test_sends_the_keys_the_copy_needs_and_no_other(self):
        vps = Hostinger()
        self.play(vps, "repeter", SHA)
        env = deployer.parse_env(vps.sent[0]["environment"])
        self.assertEqual({"APP_REVISION", "NODE_REVISION", "REPETITION_RUN", "SCHOOL_SPACE_ENABLED", *KEYS}, set(env))
        self.assertEqual((SERVED, SHA), (env["APP_REVISION"], env["NODE_REVISION"]))
        self.assertNotIn("fuite-", vps.sent[0]["environment"])
        self.assertNotIn("password", vps.sent[0]["content"].lower())

    def test_the_keys_of_the_github_environment_come_first(self):
        vps = Hostinger()
        self.play(vps, "repeter", SHA, environ={"LNCLASS_NODE_PRIMARY_KEY": "cle-github"})
        self.assertEqual("cle-github", deployer.parse_env(vps.sent[0]["environment"])["NODE_PRIMARY_KEY"])

    def test_essai_sends_nothing(self):
        vps = Hostinger()
        self.play(vps, "essai", SHA)
        self.assertTrue(self.ok)
        self.assertEqual(([], []), (vps.sent, vps.deleted))


class RefusalTest(Case):
    def refused(self, vps, message, **options):
        out = self.play(vps, "repeter", SHA, **options)
        self.assertFalse(self.ok)
        self.assertIn(message, out)
        self.assertEqual(([], []), (vps.sent, vps.deleted), "rien envoyé, rien supprimé")
        return out

    def test_a_project_already_there(self):
        for env in ({"APP_REVISION": SERVED}, {"REPETITION_RUN": "76-1"}):
            self.refused(Hostinger(existing=env), "déjà sur le VPS")

    def test_a_name_that_is_served(self):
        self.assertNotIn(repetition.PROJECT, [e["project"] for e in deployer.ENVIRONMENTS.values()] + ["lnclass-construction"])
        for name in ("lnclass", "lnclass-develop"):
            with mock.patch.object(repetition, "PROJECT", name):
                self.refused(Hostinger(), "environnement servi")

    def test_missing_keys_give_their_names_only(self):
        vps = Hostinger()
        for name in ("RAILS_MASTER_KEY", "NODE_PRIMARY_KEY", "NODE_KEY_DERIVATION_SALT"):
            del vps.projects["lnclass"][name]
        out = self.refused(vps, "RAILS_MASTER_KEY, LNCLASS_NODE_PRIMARY_KEY, LNCLASS_NODE_KEY_DERIVATION_SALT")
        self.assertNotIn("cle-fictive", out)

    def test_a_private_or_absent_image_a_later_schema_and_a_short_sha(self):
        self.refused(Hostinger(), "absente ou privée", published=False)
        self.refused(Hostinger(), "1 migration(s)", ahead=["db/migrate/1.rb"])
        out = self.play(Hostinger(), "repeter", "abc")
        self.assertIn("SHA complet", out)
        self.assertFalse(self.ok)

    def test_the_image_it_tries_is_not_the_one_the_deployment_serves(self):
        self.assertEqual("lnclassapp/lnclass-node-repetition", deployer.NODE_IMAGE)
        text = (ROOT / "script/hostinger/deployer.py").read_text() + (ROOT / "deploy/hostinger/compose.yaml").read_text()
        self.assertNotIn("lnclass-node-repetition", text)


class DeletionTest(Case):
    def failed(self, vps, message, **options):
        out = self.play(vps, "repeter", SHA, **options)
        self.assertFalse(self.ok)
        self.assertIn(message, out)
        self.assertEqual({PROJECT}, set(vps.deleted))
        self.assert_gone(vps)
        return out

    def test_after_a_failed_step_a_missing_step_a_dead_program_and_a_silence(self):
        self.failed(Hostinger(GOOD[:4] + ["repetition cartes ECHEC cause=cle"] + GOOD[5:]), "étapes en échec : cartes")
        self.failed(Hostinger(GOOD[:3] + GOOD[-1:]), "non jouées : lignes-avant")
        self.failed(Hostinger(GOOD[:3], runner="exited"), "arrêté avant son verdict")
        self.failed(Hostinger(GOOD[:3]), "aucun verdict après 60 s", timeout=60)

    def test_after_a_failed_start(self):
        self.failed(Hostinger(up="error"), "action en ÉCHEC")

    def test_after_an_unreadable_log_and_a_cancelled_run(self):
        for error, message in ((SystemExit("Hostinger GET: 500"), "illisible cinq fois"), (KeyboardInterrupt(), "")):
            vps = Hostinger()
            vps.on_logs = mock.Mock(side_effect=error)
            self.failed(vps, message)

    def test_tries_again_then_says_what_is_left(self):
        vps = Hostinger()
        vps.refused = 2
        self.play(vps, "repeter", SHA)
        self.assertTrue(self.ok)
        self.assert_gone(vps)
        vps = Hostinger()
        vps.refused = 9
        self.assertIn("TOUJOURS sur le VPS", self.play(vps, "repeter", SHA))
        self.assertFalse(self.ok)

    def test_says_when_the_production_moved(self):
        vps = Hostinger()
        real, vps.moved = vps.__call__, False

        def moving(path, *rest, **options):
            found = real(path, *rest, **options)
            return [] if path == "/docker/lnclass/containers" and vps.deleted else found
        out = self.play(moving, "repeter", SHA)
        self.assertFalse(self.ok)
        self.assertIn("ont changé", out)

    def test_cleaning_only_takes_a_rehearsal(self):
        ours = Hostinger(existing={"REPETITION_RUN": "77-1"})
        self.play(ours, "nettoyer")
        self.assertTrue(self.ok)
        self.assert_gone(ours)
        for env in ({"REPETITION_RUN": "76-1"}, {"APP_REVISION": SERVED}):
            other = Hostinger(existing=env)
            self.assertIn("rien supprimé", self.play(other, "nettoyer"))
            self.assertEqual([], other.deleted)
        left = Hostinger(existing={"REPETITION_RUN": "12-1"})
        self.play(left, "nettoyer", environ={"REPETITION_RUN": ""})
        self.assertTrue(self.ok)
        self.assert_gone(left)


class PublicLogTest(Case):
    def test_nothing_recognisable_comes_out(self):
        leaking = [line for word in PRIVATE for line in (
            word, f"ERROR: duplicate key ({word})", f"repetition cartes OK total={word}", f"repetition {word} OK",
            f"repetition cartes ECHEC cause={word}", f"repetition cartes OK total=12 {word}", f"repetition cartes OK {word}=3")]
        for lines, runner in ((leaking + GOOD, "running"), (leaking, "exited"), ([f"{w} {GOOD[4]}" for w in PRIVATE] + GOOD, "running")):
            out = self.play(Hostinger(lines, runner=runner), "repeter", SHA)
            for word in PRIVATE:
                self.assertNotIn(word, out)
            self.assertIn("non montrées", out)

    def test_a_refusal_that_quotes_a_key_is_not_repeated(self):
        def refuse(*_):
            raise SystemExit(f"Hostinger POST /docker: 422 {KEYS['NODE_PRIMARY_KEY']}")
        with mock.patch.object(deployer, "send", refuse):
            out = self.play(Hostinger(), "repeter", SHA)
        self.assertIn("envoi refusé", out)
        self.assertNotIn("cle-fictive", out)

    def test_the_words_are_those_of_the_program(self):
        source = (ROOT / "js/trial/rehearsal/src/lines.ts").read_text()
        for name in ("STEPS", "CAUSES", "NAMES"):
            block = re.search(rf"export const {name} = \[(.*?)\] as const", source, re.S)[1]
            self.assertEqual(getattr(repetition, name), re.findall(r'"([^"]+)"', block))


if __name__ == "__main__":
    unittest.main()

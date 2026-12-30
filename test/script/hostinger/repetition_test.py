# Tests of script/hostinger/repetition.py against a fake Hostinger. Run: python3 -I test/script/hostinger/repetition_test.py
import contextlib, email.message, importlib.util, io, os, pathlib, re, subprocess, unittest, urllib.error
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
# The images the production needs: whatever a deletion names is lost.
KEPT = {f"lnclass-app:{SERVED}", "postgres:18"}
IMAGES = {name: [i.replace("${NODE_REVISION:?NODE_REVISION manquant}", SHA).replace("${APP_REVISION:?APP_REVISION manquant}", SERVED)
                 for i in re.findall(r"^ +image: (\S.*)$", (ROOT / "deploy/hostinger" / name).read_text(), re.M)]
          for name in ("repetition.yaml", "repetition-vide.yaml")}
PRIVATE = ["Kouadioleak", "+2250707070707", "0707070707", "cle-fictive", "fuite-", "9f1c7a2e-1111-4222-8333-123456789abc"]


def refusal(code, retry_after=None):
    """What deployer.hostinger does with a refusal: the answer stays behind the SystemExit."""
    headers = email.message.Message()
    if retry_after:
        headers["Retry-After"] = retry_after
    try:
        raise urllib.error.HTTPError("https://api", code, "", headers, None)
    except urllib.error.HTTPError:
        raise SystemExit(f"Hostinger: {code}")


class Hostinger:
    """The Docker projects of a VPS, as deployer.hostinger answers for them."""

    def __init__(self, lines=GOOD, existing=None, runner="running", up="success"):
        self.projects = {"lnclass": dict(PRODUCTION_ENV), "lnclass-develop": {"APP_REVISION": SERVED}}
        if existing is not None:
            self.projects[PROJECT] = existing
        self.lines, self.runner, self.up = lines, runner, up
        self.images = {PROJECT: IMAGES["repetition.yaml"]}
        self.deleted, self.sent, self.lost, self.on_logs = [], [], set(), None
        # (method, end of the path) → how many of these calls fail, and how.
        self.failures, self.fail = {}, lambda: refusal(500)

    def __call__(self, path, payload=None, method="GET", missing_ok=False):
        for (verb, end), left in self.failures.items():
            if left and method == verb and path.endswith(end):
                self.failures[verb, end] -= 1
                self.fail()
        if path.startswith("/actions/"):
            return {"state": self.up if path == "/actions/1" else "success"}
        if method == "POST":
            self.sent.append(payload)
            self.projects[payload["project_name"]] = deployer.parse_env(payload["environment"])
            empty = "lnclass-app" not in payload["content"]
            self.images[payload["project_name"]] = IMAGES["repetition-vide.yaml"] * 4 if empty else IMAGES["repetition.yaml"]
            return {"id": len(self.sent), "state": "started"}
        project, _, rest = path.removeprefix("/docker/").partition("/")
        if method == "DELETE":
            self.deleted.append(project)
            self.lost |= set(self.images[project])
            self.projects.pop(project, None)
            return {"id": 9}
        if project not in self.projects:
            return None
        if rest == "containers":
            if project == PROJECT:
                return [{"name": f"{PROJECT}-{name}-1", "image": image, "state": self.runner if name == "runner" else "running"}
                        for name, image in zip(("db", "restore", "app", "runner"), self.images[PROJECT])]
            return [{"name": f"{project}-app-1", "image": "x", "state": "running"}]
        if rest == "logs":
            if self.on_logs:
                self.on_logs()
            return [{"service": "runner", "entries": [{"line": line} for line in self.lines]}]
        return {"content": "x", "environment": "\n".join(f"{k}={deployer.quote(v)}" for k, v in self.projects[project].items())}


class Case(unittest.TestCase):
    def play(self, vps, *arguments, ahead=(), built=True, known=True, environ=None, timeout=1800):
        """Everything the run prints, its exit message included, and whether it succeeded."""
        clock, out = [0.0], io.StringIO()
        self.clock = clock
        tick = lambda seconds: clock.__setitem__(0, clock[0] + seconds)
        environ = {k: v for k, v in os.environ.items() if not k.startswith("LNCLASS_")} | {"REPETITION_RUN": "77-1"} | (environ or {})
        with mock.patch.object(deployer, "hostinger", vps), \
             mock.patch.object(repetition.subprocess, "run", lambda *_, **__: subprocess.CompletedProcess([], 0 if known else 1)), \
             mock.patch.object(repetition, "migrations_ahead", lambda *_: list(ahead)), \
             mock.patch.object(deployer, "in_revision", lambda *_: built), \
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
        self.assertEqual([PROJECT], vps.deleted)
        self.assertEqual(set(), vps.lost & KEPT, "les images de la production restent")


class RehearsalTest(Case):
    def test_sends_follows_and_deletes_its_own_project_only(self):
        vps = Hostinger()
        out = self.play(vps, "repeter", SHA)
        self.assertTrue(self.ok, out)
        self.assertIn("RÉPÉTITION OK", out)
        self.assertIn("supprimé, absent du VPS", out)
        self.assertEqual([PROJECT] * 2, [p["project_name"] for p in vps.sent])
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

    def test_an_older_revision_a_later_schema_and_a_short_sha(self):
        self.refused(Hostinger(), "révision antérieure à la répétition", built=False)
        self.refused(Hostinger(), "1 migration(s)", ahead=["db/migrate/1.rb"])
        out = self.play(Hostinger(), "repeter", "abc")
        self.assertIn("SHA complet", out)
        self.assertFalse(self.ok)
        self.refused(Hostinger(), "absente de origin/Develop", known=False)

    def test_the_image_it_tries_is_not_the_one_the_deployment_serves(self):
        self.assertEqual("lnclass-node-repetition:", repetition.THROWAWAY)
        self.assertEqual("js/trial/rehearsal/Dockerfile", repetition.DOCKERFILE)
        self.assertNotIn("lnclass-node-repetition", deployer.DOCKERFILES)
        text = (ROOT / "script/hostinger/deployer.py").read_text() + (ROOT / "deploy/hostinger/compose.yaml").read_text()
        self.assertNotIn("lnclass-node-repetition", text)


class DeletionTest(Case):
    def failed(self, vps, message, **options):
        out = self.play(vps, "repeter", SHA, **options)
        self.assertFalse(self.ok)
        self.assertIn(message, out)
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
        for error, message in ((SystemExit("Hostinger GET: 500"), "illisible pendant 5 min"), (KeyboardInterrupt(), "")):
            vps = Hostinger()
            vps.on_logs = mock.Mock(side_effect=error)
            self.failed(vps, message)

    def test_an_empty_project_without_keys_takes_the_place_of_the_copy_before_the_deletion(self):
        vps = Hostinger()
        self.play(vps, "repeter", SHA)
        content, env = vps.sent[1]["content"], deployer.parse_env(vps.sent[1]["environment"])
        self.assertEqual({"NODE_REVISION": SHA, "REPETITION_RUN": "77-1"}, env)
        self.assertNotIn("lnclass-app", content)
        self.assertEqual(set(IMAGES["repetition-vide.yaml"]), vps.lost)

    def test_never_deletes_what_still_names_an_image_of_the_production(self):
        for end, count in (("/docker", 99), ("/containers", 99)):
            vps = Hostinger()
            verb = "POST" if end == "/docker" else "GET"
            vps.on_logs = lambda vps=vps, key=(verb, end), count=count: vps.failures.update({key: count})
            out = self.play(vps, "repeter", SHA)
            self.assertFalse(self.ok)
            self.assertIn("pas supprimé", out)
            self.assertIn("50 min", out)
            self.assertIn("ne PAS supprimer le projet dans hPanel", out)
            self.assertEqual([], vps.deleted)
        # Applied, says the API, but one container still runs the image of Rails.
        vps = Hostinger()
        with mock.patch.dict(IMAGES, {"repetition-vide.yaml": IMAGES["repetition.yaml"]}):
            self.assertIn("pas supprimé", self.play(vps, "repeter", SHA))
        self.assertEqual([], vps.deleted)

    def test_a_deletion_is_patient_and_as_slow_as_the_api_asks(self):
        vps = Hostinger()
        vps.failures = {("DELETE", "/down"): 6}
        self.play(vps, "repeter", SHA)
        self.assertTrue(self.ok)
        self.assert_gone(vps)
        vps = Hostinger()
        vps.failures, vps.fail = {("DELETE", "/down"): 1}, lambda: refusal(429, "200")
        self.play(vps, "repeter", SHA)
        self.assertGreaterEqual(self.clock[0], 200)
        self.assert_gone(vps)

    def patience(self, failures, seconds):
        """When `patient` called again, each call failing in turn."""
        clock, calls = [0.0], []

        def call():
            calls.append(clock[0])
            if len(calls) <= len(failures):
                failures[len(calls) - 1]()

        with mock.patch.object(repetition.time, "monotonic", lambda: clock[0]), \
             mock.patch.object(repetition.time, "sleep", lambda s: clock.__setitem__(0, clock[0] + s)):
            repetition.patient(call, seconds)
        return calls

    def test_a_wait_longer_than_the_time_left_still_leaves_a_last_try(self):
        self.assertEqual([0, 270], self.patience([lambda: refusal(429, "3600")], 300))

    def test_an_older_refusal_does_not_slow_down_another_failure(self):
        def lost_after_a_refusal():
            try:
                refusal(429, "200")
            except SystemExit:
                raise ConnectionResetError
        self.assertEqual([0, 5], self.patience([lost_after_a_refusal], 300))

    def test_an_empty_project_that_will_not_go_can_be_deleted_by_hand(self):
        vps = Hostinger()
        vps.failures = {("DELETE", "/down"): 99}
        out = self.play(vps, "repeter", SHA)
        self.assertFalse(self.ok)
        self.assertIn("TOUJOURS sur le VPS, mais vide", out)
        self.assertGreaterEqual(self.clock[0], 300)
        self.play(vps, "nettoyer")
        vps.failures = {}
        self.assertIn("supprimé, absent", self.play(vps, "nettoyer"))
        self.assertEqual(2, len(vps.sent), "déjà vide : pas renvoyé")
        self.assert_gone(vps)

    def test_one_lost_answer_does_not_stop_the_rehearsal(self):
        for end in ("/containers", "/logs", "/actions/1", "/actions/2", "/docker/lnclass/containers"):
            for fail in (lambda: refusal(502), mock.Mock(side_effect=ConnectionResetError)):
                vps = Hostinger()
                vps.fail = fail
                real, state = vps.__call__, {"left": 3}

                def flaky(path, *rest, **options):
                    if vps.sent and path.endswith(end) and state["left"]:
                        state["left"] -= 1
                        fail()
                    return real(path, *rest, **options)
                out = self.play(flaky, "repeter", SHA)
                self.assertTrue(self.ok, f"{end} : {out}")
                self.assertEqual(0, state["left"], end)
                self.assert_gone(vps)

    def late(self, after):
        """The answer to the sending is lost; the project appears `after` seconds later, or never."""
        vps = Hostinger()
        real, waiting = vps.__call__, []

        def lossy(path, payload=None, method="GET", missing_ok=False):
            if method == "POST" and not waiting:
                waiting.append((self.clock[0], payload))
                raise SystemExit("Hostinger POST /docker: injoignable")
            if waiting and waiting[0][1] and after is not None and self.clock[0] >= waiting[0][0] + after:
                payload_sent = waiting[0][1]
                waiting[0] = (0, None)
                real("/docker", payload_sent, "POST")
            return real(path, payload, method, missing_ok)
        return vps, lossy

    def test_a_project_that_appears_after_a_lost_answer_is_deleted(self):
        vps, lossy = self.late(200)
        out = self.play(lossy, "repeter", SHA)
        self.assertFalse(self.ok)
        self.assertIn("supprimé, absent", out)
        self.assert_gone(vps)

    def test_says_only_what_was_seen_when_it_never_appears(self):
        vps, lossy = self.late(None)
        out = self.play(lossy, "repeter", SHA)
        self.assertIn("pas vu sur le VPS pendant 5 min", out)
        self.assertNotIn("supprimé", out)
        self.assertGreaterEqual(self.clock[0], 300)
        self.assertEqual([], vps.deleted)

    def test_the_cleaning_step_of_a_killed_run_watches_too(self):
        self.assertIn("pas vu sur le VPS pendant 5 min", self.play(Hostinger(), "nettoyer"))
        self.assertTrue(self.ok)
        self.assertIn("absent du VPS au moment du contrôle", self.play(Hostinger(), "nettoyer", environ={"REPETITION_RUN": ""}))
        self.assertEqual(0, self.clock[0])

    def test_a_project_that_cannot_be_read_is_not_called_absent(self):
        vps = Hostinger()
        vps.failures = {("GET", f"/docker/{PROJECT}"): 99}
        out = self.play(vps, "nettoyer")
        self.assertFalse(self.ok)
        self.assertIn("impossible à contrôler", out)

    # Even without GitHub nor the API: each service ends by itself, after the longest rehearsal and within the hour.
    def test_the_bounds_add_up(self):
        lifetimes = re.findall(r'entrypoint: \["timeout", "-k", "10", "(\d+)", "bash", "-c"\]', (ROOT / "deploy/hostinger/repetition.yaml").read_text())
        self.assertEqual([str(repetition.LIFETIME)], lifetimes)
        self.assertGreater(repetition.LIFETIME, repetition.SENDING + repetition.TIMEOUT)
        self.assertLess(repetition.LIFETIME, 3600)
        workflow = (ROOT / ".github/workflows/repetition.yml").read_text().split("  repetition:\n")[1]
        job, checks, building, rehearsal, cleaning, asked = [int(minutes) * 60 for minutes in re.findall(r"timeout-minutes: (\d+)", workflow)]
        removal = repetition.OUTAGE + repetition.EMPTYING + repetition.DELETION
        self.assertGreaterEqual(rehearsal, repetition.SENDING + repetition.TIMEOUT + removal + 2 * repetition.OUTAGE + 300)
        self.assertGreaterEqual(min(cleaning, asked), removal + 300)
        self.assertGreaterEqual(job, checks + building + rehearsal + cleaning + 300)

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
        ours = Hostinger(existing={"REPETITION_RUN": "77-1", "NODE_REVISION": SHA})
        self.play(ours, "nettoyer")
        self.assertTrue(self.ok)
        self.assert_gone(ours)
        for env in ({"REPETITION_RUN": "76-1"}, {"APP_REVISION": SERVED}):
            other = Hostinger(existing=env)
            self.assertIn("rien supprimé", self.play(other, "nettoyer"))
            self.assertEqual([], other.deleted)
        left = Hostinger(existing={"REPETITION_RUN": "12-1", "NODE_REVISION": SHA})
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

# Tests of script/hostinger/copie.py against a fake Hostinger. Run: python3 -I test/script/hostinger/copie_test.py
import contextlib
import importlib.util
import io
import pathlib
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("copie", ROOT / "script" / "hostinger" / "copie.py")
copie = importlib.util.module_from_spec(spec)
spec.loader.exec_module(copie)


def container(name, health="", state="running"):
    return {"name": f"lnclass-copie-{name}-1", "state": state, "health": health}


HEALTHY = [container("chiffrement", "healthy"), container("courrier")]


class CopieTest(unittest.TestCase):
    def run_with(self, answer):
        out = io.StringIO()
        with mock.patch.object(copie.deployer, "hostinger", return_value=answer) as api:
            with contextlib.redirect_stdout(out):
                try:
                    copie.main()
                    code = None
                except SystemExit as stop:
                    code = stop.code
        api.assert_called_once_with("/docker/lnclass-copie/containers", missing_ok=True)
        return code, out.getvalue()

    def test_a_recent_copy_passes(self):
        self.assertEqual(self.run_with(HEALTHY), (None, "Copie hors du serveur : à jour.\n"))

    def test_an_absent_project_fails(self):
        for answer in (None, [], {}):
            with self.subTest(answer=answer):
                code, out = self.run_with(answer)
                self.assertIn("est absent", code)
                self.assertEqual(out, "")

    def test_anything_but_healthy_is_late(self):
        for health in ("unhealthy", "starting", "", None):
            with self.subTest(health=health):
                code, _ = self.run_with([container("chiffrement", health), container("courrier")])
                self.assertIn("Aucune copie complète envoyée depuis 8 jours", code)

    def test_a_stopped_encryption_service_is_late(self):
        code, _ = self.run_with([container("chiffrement", "healthy", state="exited"), container("courrier")])
        self.assertIn("Aucune copie complète envoyée depuis 8 jours", code)

    def test_a_missing_encryption_service_is_late(self):
        code, _ = self.run_with([container("courrier")])
        self.assertIn("Aucune copie complète envoyée depuis 8 jours", code)

    def test_a_stopped_or_missing_mailer_fails(self):
        for found in ([HEALTHY[0]], [HEALTHY[0], container("courrier", state="exited")]):
            with self.subTest(found=found):
                code, _ = self.run_with(found)
                self.assertIn("Le service d'envoi est arrêté", code)


if __name__ == "__main__":
    unittest.main()

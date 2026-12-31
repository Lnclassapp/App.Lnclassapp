#!/usr/bin/env python3
# Tells whether the weekly encrypted copy of the database really leaves by e-mail (project « lnclass-copie »,
# deploy/hostinger/copie.yaml). Read only. The log is public: it never names the mailbox nor a file.
# Usage (.github/workflows/copie.yml): python3 -I script/hostinger/copie.py
# Tests: test/script/hostinger/copie_test.py.
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("deployer", os.path.join(HERE, "deployer.py"))
deployer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deployer)

PROJECT = "lnclass-copie"


def service(found, name):
    """The container of a service, or an empty one: an absent service is a failure like any other."""
    return next((c for c in found if c.get("name") == f"{PROJECT}-{name}-1"), {})


def main():
    found = deployer.hostinger(f"/docker/{PROJECT}/containers", missing_ok=True)
    found = [c for c in found if isinstance(c, dict)] if isinstance(found, list) else []
    if not found:
        sys.exit(f"Le projet {PROJECT} est absent : aucune copie ne part.")
    # « healthy » says that a complete copy left within 8 days; « starting » proves nothing yet.
    # A stopped container may keep its last health: its state counts too.
    encryption = service(found, "chiffrement")
    if encryption.get("health") != "healthy" or encryption.get("state") != "running":
        sys.exit("Aucune copie complète envoyée depuis 8 jours : lire les journaux du projet dans Hostinger.")
    if service(found, "courrier").get("state") != "running":
        sys.exit("Le service d'envoi est arrêté : la prochaine copie ne partira pas.")
    print("Copie hors du serveur : à jour.")


if __name__ == "__main__":
    main()

---
name: retouche
description: Fait une retouche Lnclass — un petit changement sans règle métier (libellé, espacement, icône, faute, classe CSS, clé I18n) en une PR directe, sans fiche. Utilise-la quand l'utilisateur tape /retouche <slug>, ou demande un changement d'une vue ou d'un fichier qui ne touche ni règle, ni droit, ni use case, ni route, ni migration.
---

# Retouche

Tu exécutes `docs/workflows/retouche.md`. **Lis-le maintenant.** Argument : un `<slug>` kebab-case ; s'il manque, déduis-le de la demande.

## Étape 0 — Est-ce une retouche ?

Vérifie toi-même les quatre conditions du tableau (≤ 3 fichiers hors tests ; aucune règle ni droit ; aucun use case, policy, route, migration, port ou téléversement ; aucun motif d'interface nouveau). Ne les pose pas au porteur. Une seule est fausse : dis-le en une ligne et bascule vers le cycle qui convient (`/feature`, `/bugfix`, `/refactor`).

## Étape 1 — Faire

1. Branche `fix/retouche-<slug>` depuis `Develop` à jour.
2. Le changement, et le test qui couvre le fichier touché (adapte-le s'il vérifie l'ancien rendu). En-tête HITL et I18n comme partout.
3. Un seul commit : `fix(retouche-<slug>): <ce qui change>`.

## Étape 2 — Prouver et livrer

- La preuve est le statut `pr` de GitHub ; en local, les tests des fichiers touchés suffisent.
- Une vue touchée : captures 390 px et ordinateur, envoyées au porteur, jamais commitées. Écran de l'élève : applique d'abord la skill `ecrans-wave` (une retouche qui ajoute un bloc à un écran de l'élève n'en est pas une).
- PR prête vers `Develop`. Contrat de session : tu la surveilles, tu ne finis pas sur une question.

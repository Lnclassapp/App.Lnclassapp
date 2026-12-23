---
name: bugfix
description: Ouvre et cadre un chantier de correction Lnclass (un comportement documenté ne se produit pas, mais la prod tient et un contournement existe). Utilise-la quand l'utilisateur tape /bugfix <slug>, signale un bug, une régression, un écran qui affiche le mauvais résultat, ou dit « ça ne marche pas ».
---

# Bugfix

Tu joues `docs/workflows/README.md`. **Lis-le maintenant.** Argument : un `<slug>` kebab-case ; s'il manque, déduis-le de la demande.

**La règle : le test de reproduction s'écrit avant le correctif, et il échoue.** Un test vert du premier coup ne reproduit pas le bug : réécris-le.

**Est-ce bien un bug ?** Le comportement n'a jamais été prévu : `/feature`. Correct mais lent : `/optimize`. Production cassée sans contournement : `/hotfix`.

## 1. Cadrer

1. Branche `fix/<slug>` depuis `origin/Develop` à jour ; `cp -r docs/chantiers/_TEMPLATE docs/chantiers/<slug>` si le dossier n'existe pas.
2. Fiche, section « Problème » : le symptôme tel que l'utilisateur le voit, les étapes exactes pour le reproduire, qui est touché, et si des données sont déjà fausses.
3. Trouve la **cause** : le fichier et la ligne, le chemin depuis l'écran, et pourquoi aucun test ne l'a vue. Tu ne sais pas reproduire : dis-le et demande ce qui manque, ne devine pas.
4. La demande de corriger vaut oui, sauf si le correctif touche des droits ou des données : la fiche est alors **risquée**, avec un ADR court et le oui du porteur.

## 2. Coder

1. Le test de reproduction, au niveau le plus bas qui montre le bug (domaine, puis infrastructure, puis contrôleur). Lis son message : il échoue pour la bonne raison.
2. Corrige dans la couche de la cause, pas dans la vue qui l'affiche. Un bug, un correctif : le reste part dans un autre chantier.
3. Vérifie le cas voisin, et l'élève de plusieurs classes si une classe est en jeu.
4. Données déjà fausses : une tâche de réparation dans la même PR, ou la fiche dit pourquoi non.
5. PR prête vers `Develop`, `Statut: livré` dans la fiche, commit `fix(<contexte>): …` avec `Chantier: docs/chantiers/<slug>` en pied.

## 3. Livrer

Surveille la PR jusqu'au statut `pr` vert (`docs/workflows/README.md` §3).

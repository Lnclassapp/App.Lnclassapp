---
name: hotfix
description: Ouvre un correctif d'urgence Lnclass quand la production est cassée maintenant, sans contournement, et que le correctif tient en 1 ou 2 fichiers — et ouvre obligatoirement sa suite. Utilise-la quand l'utilisateur tape /hotfix <slug>, dit que la prod est down, que des données se corrompent, ou qu'il faut corriger en urgence.
---

# Hotfix

Tu joues `docs/workflows/hotfix.md`. **Lis-le maintenant.** Argument : un `<slug>` kebab-case ; s'il manque, déduis-le de la demande.

## 1. Cadrer, en trois lignes

1. Vérifie les trois conditions : production cassée maintenant, aucun contournement, un ou deux fichiers sans migration. Une seule est fausse ou douteuse : `/bugfix`.
2. Branche `hotfix/<slug>` depuis `origin/main` à jour.
3. `docs/chantiers/<slug>/fiche.md`, réduite à l'en-tête (`hotfix`, `en cours`) et à trois lignes : constat, impact, cause supposée.
4. Annonce les fichiers que tu vas toucher, et rien d'autre. La demande de réparer vaut oui pour coder, pas pour fusionner.

## 2. Coder

- Le plus petit diff qui arrête le problème : ni nettoyage, ni renommage, ni migration. Il déborde : arrête-toi et passe en `/bugfix`.
- Le test de reproduction tout de suite si l'incident en laisse le temps, sinon dans la suite.
- Lance les tests du contexte touché.

## 3. Livrer

1. PR vers `main`, suite complète verte. **Le porteur fusionne.**
2. Rejoue en production le parcours cassé et un parcours voisin.
3. **Le jour même** : PR `main → Develop`, fusionnée avec un commit de fusion, jamais en squash.
4. **Tout de suite** : ouvre la suite (`docs/chantiers/<slug>-suivi/fiche.md`, type `bugfix`) avec ce qui reste dû : cause complète, test de reproduction, ADR si un contrat a bougé. Donne-la au porteur en une ligne.

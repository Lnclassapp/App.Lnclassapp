# ADR-0160 : Les tests de chaque contexte, et TypeScript obligatoire avant la production
<!-- index
titre: Les tests de chaque contexte, et TypeScript obligatoire avant la production
statut: Accepté
problematique: Un changement rejoue toujours les tests de son contexte (Rails ou TypeScript), et la suite TypeScript passe toujours avant la production.
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-30 |
| **Chantier** | `docs/chantiers/migration-typescript` |
| **Remplacé par** | — |

- **Règle :** Un changement rejoue toujours les tests de son contexte (Rails ou TypeScript), et la suite TypeScript passe toujours avant la production.
- **S'applique à :** `pr.yml`, `ci.yml`, `promotion.yml` ; les listes sont dans `script/ci/contextes.yml`.
- **Exceptions :** `db/` rejoue les deux ; un fichier inconnu compte comme Rails.
- **Pourquoi :** Node sert la production, Rails est arrêté.
- **Vérifié par :** `js/tools/protections`, `test/config/ci_contexte_test.rb`, `test/guards/ci_plan_test.rb`.
- **Remplace :** ADR-0158, pour la suite Rails rejouée à chaque livraison.
- **Refusé :** supprimer les tests Rails tant que Rails peut être rallumé.

# Memo — Audit UI/UX des écrans (équipe, élève, enseignant, direction)

| | |
|---|---|
| **Type de cycle** | audit (lecture seule, aucun code) |
| **Statut** | livré (rapport) |
| **Ouvert le** | 2026-12-10 |
| **Branche** | `Develop` (documentation seule) |

## Le problème

Sur ordinateur, la barre latérale « se recharge » à chaque changement d'écran. Les écrans des quatre publics ont grandi chantier par chantier, sans règle commune écrite pour tous : en-têtes, tableaux sur téléphone, filtres, retours, états de chargement diffèrent d'un écran à l'autre.

## Pour qui

Les quatre publics connectés : élève, enseignant, direction, équipe (Cockpit compris).

## Ce que livre le chantier

- [`rapport.md`](rapport.md) : mesures de la navigation et de la barre latérale, recommandation barre persistante / fenêtres superposées, constats par écran et par gravité, incohérences, accessibilité et mobile, « À trancher ».
- [`eleve.md`](eleve.md) : l'élève écran par écran (18 écrans), lots proposés.
- [`standard-ui-ux.md`](standard-ui-ux.md) : proposition de **standard UI/UX** que tout écran doit respecter (demande du porteur du 2026-12-10), à promouvoir en UDR.
- [`journal.md`](journal.md) : déroulé et `## À trancher`.

## Hors périmètre

- Aucun lot de code ouvert, aucune PR, rien vers Staging ni main.
- Pages publiques, connexion, séance d'exercice (mode concentré) : non auditées ici.
- Staging et Develop injoignables depuis la session : audit fait sur le jeu standard local (mêmes comptes, mêmes écrans).

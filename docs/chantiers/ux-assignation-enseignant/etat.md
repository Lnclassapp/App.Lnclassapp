# État — ux-assignation-enseignant

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-09 · **Vague** : 2 · **Où on en est** : lots A et B intégrés dans Develop (#781) ; vague 2 : lots C et D livrés sur la branche, PR à ouvrir (revues `security-reviewer` et `silent-failure-hunter`, puis `bin/ci-quiet`).

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| A Liste des feuilles (leçon) | autre pilote | `feature/ux-enseignant-assignation` | #781 | a3bf6caf → f861b4fdb | intégré (2026-12-06) |
| B Assignation et jours de séance | autre pilote | `feature/ux-enseignant-assignation` | #781 | a3bf6caf → f861b4fdb | intégré (2026-12-06) |
| C L'exercice en carte | session du 2026-12-09 | `claude/wizardly-goldberg-oy97kf` | #826 | b224ac08 | intégré (2026-12-09) |
| D Assigner en un appui | session du 2026-12-09 | `claude/wizardly-goldberg-oy97kf` | #826 | b224ac08 | intégré (2026-12-09) |
| E La carte de l'élève | session du 2026-12-09 | `claude/wizardly-goldberg-oy97kf` | | fdaa7c48 | livré sur la branche, revues sans point bloquant |
| F La carte de l'équipe | session du 2026-12-09 | `claude/wizardly-goldberg-oy97kf` | | 733a20c0 | livré sur la branche, revues sans point bloquant |

## Livraison

| Jalon | Date et heure | SHA ou lien | Verdict |
|---|---|---|---|
| Preuve PR | | | |
| Recette Staging | | | |
| Vérification production | | | |

## Décisions

Prises :

- 2026-12-06 · Maquettes `lecon.html`, `assigner-1` à `-4`, `jours-de-seance.html` validées — par le porteur.
- 2026-12-06 · Date de rendu inchangée (prochaine séance), affichée avant l'envoi ; pas de date libre — par le porteur.
- 2026-12-06 · Lots A et B en une seule PR (#781), un commit par lot, confiée à un pilote — par le porteur.
- 2026-12-09 · Maquette `exercice-carte-eleve-equipe.html` validée ; « Commencer » ouvre la feuille à cet exercice ; l'équipe voit « N élèves l'ont fait » — par le porteur.
- 2026-12-09 · Maquette `exercice-carte.html` validée ; un appui assigne tout de suite (bandeau « Annuler » 5 s) ; hors classe, choix de la classe au premier appui — par le porteur.

Ouvertes : `## À trancher` de [`journal.md`](journal.md).

## Relais

- Lot, PR et SHA vérifié · A et B : #781 (a3bf6caf → f861b4fdb)
- Preuve et lien · `bin/ci-quiet` niveau pr vert sur a3bf6caf
- Prochaine action et responsable · train vers Staging
- Blocage éventuel · aucun

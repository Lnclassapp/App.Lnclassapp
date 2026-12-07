# État — ux-assignation-enseignant

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-07 · **Vague** : 1 · **Où on en est** : lots A et B intégrés dans Develop (#781).

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| A Liste des feuilles (leçon) | autre pilote | `feature/ux-enseignant-assignation` | #781 | a3bf6caf → f861b4fdb | intégré (2026-12-06) |
| B Assignation et jours de séance | autre pilote | `feature/ux-enseignant-assignation` | #781 | a3bf6caf → f861b4fdb | intégré (2026-12-06) |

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

Ouvertes : `## À trancher` de [`journal.md`](journal.md).

## Relais

- Lot, PR et SHA vérifié · A et B : #781 (a3bf6caf → f861b4fdb)
- Preuve et lien · `bin/ci-quiet` niveau pr vert sur a3bf6caf
- Prochaine action et responsable · train vers Staging
- Blocage éventuel · aucun

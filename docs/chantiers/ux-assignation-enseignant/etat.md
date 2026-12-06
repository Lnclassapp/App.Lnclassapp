# État — ux-assignation-enseignant

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-06 · **Vague** : 1 · **Où on en est** : maquettes validées ; lots A et B réunis dans la PR #781, à reprendre.

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| A Liste des feuilles (leçon) | à reprendre (s'assigner avant de pousser) | `feature/ux-enseignant-assignation` | #781 | — | plan et maquette validés, code à écrire |
| B Assignation et jours de séance | à reprendre (même PR) | `feature/ux-enseignant-assignation` | #781 | — | plan et maquettes validés, code à écrire |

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

- Lot, PR et SHA vérifié · A et B : #781, doc seule (fd995db3)
- Preuve et lien · à faire : `bin/ci-quiet` sur le head final, revues `security-reviewer` et `silent-failure-hunter`
- Prochaine action et responsable · pilote de #781 : écrire A puis B ; orchestrateur : présenter les captures au porteur, vérifier, fusionner
- Blocage éventuel · #781 en attente d'un pilote

# État — pilotage-produit

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-08 · **Vague** : cadrage · **Où on en est** : memo, inventaire de tous les rôles, plan de suivi des événements, liste priorisée des tableaux de bord, maquettes HTML et PRD brouillon écrits ; en attente des réponses du porteur (`journal.md` § À trancher), dont une bloquante pour la vague 2.

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| Vague 1 : 0, A–E | — | — | — | — | à lancer après le porteur |
| Vague 2 : 0, F–H | — | — | — | — | bloquée (décision mineurs) |
| Vague 3 : I–K | — | — | — | — | UDR à écrire |
| Vague 4 : L | — | — | — | — | ADR à écrire |

## Décisions

Prises : voir `journal.md` § Décisions prises en cours de route.

Ouvertes : `journal.md` § À trancher (7 entrées, 1 bloquante).

## Relais

- Prochaine action et responsable · porteur : trancher les 7 points ; puis orchestrateur : figer le PRD, écrire l'ADR « événements d'usage v2 » et l'UDR « cockpit », lancer la vague 1.
- Blocage éventuel · événements de comportement des élèves (non réversible).

## Prompt de reprise

```
Orchestrateur de pilotage-produit. Lis docs/chantiers/pilotage-produit/etat.md et journal.md (À trancher), fige prd.md selon les réponses du porteur, écris l'ADR « événements d'usage v2 » et l'UDR « cockpit », puis lance la vague 1 (Lot 0, puis A à E en parallèle) avec executant-lot.
```

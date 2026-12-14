# État — utilisateurs-et-entretiens

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-10 · **Vague** : unique · **Où on en est** : Lot 0 commité, Lots A et B à lancer

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| 0 · socle | executant-lot (Sonnet) | feature/utilisateurs-et-entretiens | à venir (PR unique) | voir commit du lot | intégré (commité, ports gelés ; Lots A et B à lancer) |
| A · temps passé | executant-lot (Sonnet) | feature/utilisateurs-et-entretiens-lot-a | à venir (PR unique) | voir commit du lot | commité, en attente de vérification |
| B · lister, filtrer, 10 à appeler | executant-lot (Sonnet) | feature/utilisateurs-et-entretiens-lot-b | à venir (PR unique) | voir commit du lot | commité (tests du lot et `bin/system-changed` verts ; à intégrer dans la branche de chantier) |
| C · fiche, contacter, suivi | executant-lot (Sonnet) | feature/utilisateurs-et-entretiens | à venir (PR unique) | voir commit du lot | commité (tests du lot et `bin/system-changed` verts) |
| R · corrections de revue | executant-lot (Sonnet) | feature/utilisateurs-et-entretiens | à venir (PR unique) | voir commit du lot | commité (journal des paramètres, purge direction, suivi sans écrasement, 500 sur relecture, tests du PRD ; tests du lot et `bin/system-changed` verts) |

## Livraison

| Jalon | Date et heure | SHA ou lien | Verdict |
|---|---|---|---|
| Preuve PR | | | |
| Recette Staging | | | |
| Vérification production | | | |

## Décisions

Prises :

- AAAA-MM-JJ · … — par …

Ouvertes : `script/docs/a_trancher`, et les sections `## À trancher` des journaux des chantiers de la vague.

## Relais

- Lot, PR et SHA vérifié · …
- Preuve et lien · …
- Prochaine action et responsable · …
- Blocage éventuel · aucun

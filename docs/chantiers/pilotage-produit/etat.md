# État — pilotage-produit

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-09 · **Vague** : 1 (fusionnée sur Develop) · **Où on en est** : PRD figé, UDR « cockpit » écrite, ADR v2 §4.3.5 amendé (enseignant actif calculé dans l'agrégat hebdomadaire). Lot 0 restant et lots A–D fusionnés vers Develop. Reste avant le train vers Staging : un lot « suites de la vague 1 » (couverture à 100 %, report des filtres d'onglet, notes de revue).

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| X1–X3, E1–E4, test refus équipe | executant-lot / orchestrateur | — | #819–#825, #827 | — | fusionnés (journée du 2026-12-09) |
| 0 socle restant | executant-lot (Sonnet) | feature/pilotage-socle | #830 | d7652ddf | fusionné (revue sécu : 1 point corrigé avant fusion) |
| D Établissements | executant-lot (Sonnet) | feature/cockpit-etablissements | #832 | 2a247463 | fusionné (revue sécu sans bloquant) |
| C Entonnoir enseignant | executant-lot (Sonnet) | feature/cockpit-entonnoir | #833 | 7c0acc0c | fusionné (revue sécu sans bloquant) |
| B Rétention | executant-lot (Sonnet) | feature/cockpit-retention | #834 | 72700ad6 | fusionné (revue sécu sans bloquant) |
| A Cockpit de la semaine | executant-lot (Sonnet) | feature/cockpit-semaine | #835 | 412a9552 | fusionné (revue sécu sans bloquant) |
| V1-suites | executant-lot (Sonnet) | à créer | — | — | à lancer avant le train |
| Vague 2 : 0, F–H | — | — | — | — | après V1-suites |
| Vague 3 : I–K | — | — | — | — | UDR à écrire |
| Vague 4 : L | — | — | — | — | ADR à écrire |

Preuve : `bin/ci-quiet` niveau pr vert sur chaque SHA ci-dessus (ligne dans chaque PR). Recette Staging : non faite (aucun train). Production : rien.

**V1-suites (à cadrer dans `plan.md` par la prochaine session)** :
1. Couverture à 100 % exigée par le train (ADR-0024) : `teams/dashboards_controller.rb` (branches l. 60, 65, 70, 77, ligne 71), ports `cockpit_read_port`, `teacher_funnel_read_port`, `retention_read_port` (méthodes abstraites non jouées), branches l. 35 et 74 de `teacher_funnel_query.rb`.
2. `_week_picker` et `_tabs` ne reportent pas `population` ni `split` : changer de semaine remet Élèves / Tous (Lot B).
3. `_bars` ne remplit pas la largeur à 1440 px (Lot A).
4. UDR « cockpit » à corriger avant numérotation : tableau de rétention S+1 à S+6 (pas 8) ; jetons `brand` (fait).
5. Notes des revues (journal § À trancher, « Revues de sécurité de la vague 1 »).
6. Partials et actions orphelins de l'ancien AARRR (`cohorts`, `schools`, `_tiles`, …) : suppression au Lot 0 de la vague 2 (UDR « cockpit » §4).
7. Jeu standard : les élèves sont tous inscrits le jour du chargement, la Rétention et l'Entonnoir y sont vides sans étalement ; étaler `signed_up_on` dans `db/seeds/standard/pilotage.rb`.

## Décisions

Prises : voir `journal.md` § Décisions prises en cours de route. Le 2026-12-09, l’orchestrateur a figé le PRD et le plan de la vague 1 et amendé l’ADR v2 §4.3.5 en appliquant l’option prudente (règle dans l’agrégat, journal inchangé).

Ouvertes (réversibles, option prudente appliquée) : North Star (élèves apprenants de la semaine), définition de l'enseignant actif, objectifs (4 semaines de base puis +5 %/semaine), D1/D3/D5, affiche (`poster`) en attente par décision du porteur.

## Relais

- Prochaine action · nouvelle session d'orchestration : cadrer et lancer V1-suites (Sonnet), puis train vers Staging (suite complète sur GitHub), puis vague 2.
- Blocage éventuel · aucun.

## Prompt de reprise

```
Orchestrateur de pilotage-produit, fin de vague 1. Lis docs/chantiers/pilotage-produit/etat.md (§ V1-suites) et journal.md (À trancher). Cadre le lot V1-suites dans plan.md, lance-le avec executant-lot (modèle Sonnet), revue et CI, fusion vers Develop, puis prépare le train vers Staging. Captures 390 et 1440 px au porteur. Termine en mettant à jour etat.md.
```

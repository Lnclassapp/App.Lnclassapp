# État — pilotage-produit

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-09 (fin de V1-suites) · **Vague** : 1 (fusionnée sur Develop, suites comprises) · **Où on en est** : lots 0, A–D et V1-suites fusionnés vers Develop. Jeu standard étalé : Rétention et Entonnoir remplis. Train vers Staging **préparé, non lancé**.

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| X1–X3, E1–E4, test refus équipe | executant-lot / orchestrateur | — | #819–#825, #827 | — | fusionnés (journée du 2026-12-09) |
| 0 socle restant | executant-lot (Sonnet) | feature/pilotage-socle | #830 | d7652ddf | fusionné (revue sécu : 1 point corrigé avant fusion) |
| D Établissements | executant-lot (Sonnet) | feature/cockpit-etablissements | #832 | 2a247463 | fusionné (revue sécu sans bloquant) |
| C Entonnoir enseignant | executant-lot (Sonnet) | feature/cockpit-entonnoir | #833 | 7c0acc0c | fusionné (revue sécu sans bloquant) |
| B Rétention | executant-lot (Sonnet) | feature/cockpit-retention | #834 | 72700ad6 | fusionné (revue sécu sans bloquant) |
| A Cockpit de la semaine | executant-lot (Sonnet) | feature/cockpit-semaine | #835 | 412a9552 | fusionné (revue sécu sans bloquant) |
| V1-suites | executant-lot (Sonnet) | feature/pilotage-v1-suites | #836 | 7f6558bc | fusionné (revue sécu sans bloquant, 1 note) |
| Vague 2 : 0, F–H | — | — | — | — | après V1-suites |
| Vague 3 : I–K | — | — | — | — | UDR à écrire |
| Vague 4 : L | — | — | — | — | ADR à écrire |

Preuve : `bin/ci-quiet` niveau pr vert sur chaque SHA ci-dessus (ligne dans chaque PR). Recette Staging : non faite (aucun train). Production : rien.

**V1-suites** : fait (#836, fiche dans `plan.md`). Point 6 (orphelins de l'ancien AARRR) reporté au Lot 0 de la vague 2. Jeu standard local : 8 cohortes élèves non vides, S+1 à S+4 non nulles ; Entonnoir enseignant 8 → 8 → 8 → 3 → 0 (marches 5 et suivantes non alimentées par le jeu). Note de revue reportée : un test qui vérifie que `db/seeds/standard/pilotage.rb` refuse la production (il réécrit désormais `users.created_at`) — à faire au Lot 0 de la vague 2.

**Constats de la session parente (2026-12-09), vérifiés sur le jeu standard local après V1-suites** : tuiles « Élèves activés » (14), « Rétention S+1 » (8 %), « Acquisition » (176) remplies ; Rétention et Entonnoir non vides ; barres pleine largeur à 1440 px. Restent :
- develop.lnclass.com : le compte équipe de l'environnement (variable `LNCLASS_TEAM_CONTACT`) arrive sur `/students` et `/teams/dashboard` rend 404 — ce compte n'y a pas de profil équipe, ou la connexion choisit un autre profil. À vérifier avant la recette du Cockpit sur Develop et Staging.
- « Ce qui a bougé » dit « Rétention S+1 en hausse de 31,6 % » quand la tuile dit « +2 pts » : la variation de la rétention doit s'y dire en points (petite correction, Lot 0 de la vague 2).

**Train vers Staging (préparé, non lancé)** : `origin/Develop` 7672576 a 48 commits absents de `origin/Staging`. À faire par la session de train : PR `Develop` → `Staging`, suite complète sur GitHub (statut `ci`, tâches ≤ 5 min), revue `security-reviewer` du diff de la vague 1, recette Staging des 4 onglets (390 et 1440 px) après `bin/jeu-standard` ; vérifier sur develop.lnclass.com que la Rétention et l'Entonnoir sont remplis une fois le jeu rejoué.

## Décisions

Prises : voir `journal.md` § Décisions prises en cours de route. Le 2026-12-09, l’orchestrateur a figé le PRD et le plan de la vague 1 et amendé l’ADR v2 §4.3.5 en appliquant l’option prudente (règle dans l’agrégat, journal inchangé).

Ouvertes (réversibles, option prudente appliquée) : North Star (élèves apprenants de la semaine), définition de l'enseignant actif, objectifs (4 semaines de base puis +5 %/semaine), D1/D3/D5, affiche (`poster`) en attente par décision du porteur.

## Relais

- Prochaine action · lancer le train vers Staging (accord du porteur requis), puis vague 2 (Lot 0 : orphelins AARRR, test de garde du seed).
- Blocage éventuel · aucun.

## Prompt de reprise

```
Orchestrateur de pilotage-produit, train vers Staging. Lis docs/chantiers/pilotage-produit/etat.md (§ Train vers Staging). Ouvre la PR Develop → Staging, suite complète sur GitHub, revue sécurité du diff de la vague 1, recette Staging des 4 onglets du Cockpit (captures 390 et 1440 px au porteur). Ne fusionne vers Staging qu'avec le statut ci vert. Puis cadre le Lot 0 de la vague 2. Termine en mettant à jour etat.md.
```

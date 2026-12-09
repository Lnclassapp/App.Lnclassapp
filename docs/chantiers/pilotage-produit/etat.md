# État — pilotage-produit

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-09 · **Vague** : 1 (lancée) · **Où on en est** : porteur a tranché (élèves suivis pour tous, ordre des vagues validé, vacances saisies par le porteur). ADR « événements d'usage v2 » écrit (Accepté). Lot E (événements P1) livré et fusionné en avance avec ses suites ; corrections hors chantier X1–X3 fusionnées. Reste de la vague 1 : Lot 0 (hors ce qui est déjà fait), puis A–D.

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| X1 Markdown suivi | executant-lot | bugfix/remediation-markdown | #819 | f8ee0d93 | fusionné |
| X3 fiche lente (constat) | executant-lot | — | #820 | c33a2323 | fusionné |
| X2 « Ma classe » vide | executant-lot | retouche/ma-classe-vide | #821 | 6576b3c8 | fusionné |
| E1 événements P1 | executant-lot | feature/evenements-p1 | #822 | 90cf8514 | fusionné (revue sécu OK) |
| E2 suites revue | executant-lot | feature/evenements-p1-suites | #823 | 2d6e0014 | fusionné |
| E3 devoir dans followup_viewed | executant-lot | feature/followup-viewed-devoir | #824 | 8cf90b4b | fusionné |
| E4 canal QR | executant-lot | feature/partage-qr | #825 | 5282f87d | fusionné |
| test refus équipe | orchestrateur | test/analytics-refus-equipe | #827 | c5f735fa | fusionné |
| Vague 1 : Lot 0 restant | nouvelle session d'orchestration | — | — | — | à lancer |
| Vague 1 : A–D | idem | — | — | — | après Lot 0 |
| Vague 2 : 0, F–H | — | — | — | — | après vague 1 |
| Vague 3 : I–K | — | — | — | — | UDR à écrire |
| Vague 4 : L | — | — | — | — | ADR à écrire |

Lot 0 déjà fait par E1–E4 : noms P1 + CHECK, `RecordView`, routes « enregistrer puis rediriger », ADR événements v2. Reste au Lot 0 : semaine scolaire et calendrier des vacances (référentiel saisi par le porteur), `active_day` enseignant si absent, onglets du Cockpit (routes, nav équipe), reprise du journal dans le jeu standard, UDR « cockpit », figer `prd.md`.

## Décisions

Prises : voir `journal.md` § Décisions prises en cours de route.

Ouvertes (réversibles, option prudente appliquée) : North Star (élèves apprenants de la semaine), définition de l'enseignant actif, objectifs (4 semaines de base puis +5 %/semaine), D1/D3/D5, affiche (`poster`) en attente par décision du porteur.

## Relais

- Prochaine action · nouvelle session d'orchestration : vague 1 (Lot 0 restant, puis A–D en parallèle).
- Blocage éventuel · aucun.

## Prompt de reprise

```
Orchestrateur de pilotage-produit, vague 1. Lis docs/chantiers/pilotage-produit/etat.md, plan.md, prd.md, tableaux-de-bord.md, maquettes/ et journal.md (À trancher). Le Lot E est déjà livré (#822–#825, #827). Fige prd.md, écris l'UDR « cockpit », fais le Lot 0 restant, puis lance A à D en parallèle avec executant-lot (worktrees). Revue sécurité sur chaque PR qui touche use case, policy ou route ; fusion vers Develop quand CI verte et revue sans bloquant (accord du porteur du 2026-12-09) ; captures 390 et 1440 envoyées au porteur pour chaque écran. Options prudentes du journal appliquées pour les décisions ouvertes. Termine en mettant à jour etat.md.
```

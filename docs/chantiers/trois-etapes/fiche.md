# Fiche — De cinq phases à trois étapes

| | |
|---|---|
| **Type de cycle** | refactoring |
| **Statut** | livré |
| **Ouvert le** | 2026-12-23 |
| **Poids** | normal |

## Problème

Une fonctionnalité passe par cinq phases et jusqu'à six documents (médiane : 2 573 mots). Les règles se contredisent : la ligne de preuve collée et Staging sont supprimés depuis le 2026-12-14, mais des consignes les exigent encore.

## Critères d'acceptation

1. Un nouveau chantier copie un seul fichier, `fiche.md`, et l'index des chantiers le lit.
2. La boîte de décisions lit les questions ouvertes d'une fiche, et encore celles des anciens journaux.
3. Aucune règle, skill ou consigne d'agent ne demande Staging, une ligne de preuve collée ou la CI locale.
4. La livraison automatique se répète à blanc sans lever la suspension.

## Hors périmètre

- Lever `PROMOTION_SUSPENDUE` ou livrer en production.
- Réécrire les documents des anciens chantiers.
- Retirer le semis et le test de Staging, trier les tests d'écran et vider la liste « À trancher ».

## Risque

Aucun droit ni donnée. La répétition à blanc ne peut pas déplacer `main` : la tâche `production` l'exclut.

# Fiche — Les retours du porteur pendant ses tests du site de test

| | |
|---|---|
| **Type de cycle** | bugfix |
| **Statut** | en cours |
| **Ouvert le** | 2026-12-29 |
| **Poids** | normal |

## Problème

Le porteur essaie la nouvelle version de Lnclass sur le site de test ([passage à TypeScript](../migration-typescript/fiche.md)). Cette fiche est la liste unique des idées et des défauts qu'il a relevés le 2026-12-29.

## Liste

| N° | Point | Constat | Décision | État |
|---|---|---|---|---|
| 1 | Imports (leçons, établissements, DRENA) | Ils fonctionnent. | Rien à faire. | Vu |
| 2 | Caisse | Elle existe. Au téléphone, elle est sous « Plus ». | Rien à faire. | Vu |
| 3 | Tableaux des feuilles | Des balises sont visibles. | Corriger. | Corrigé, pas encore en ligne |
| 4 | Leçons d'histoire-géographie | On y voit des mathématiques : ce sont des leçons de remplissage. | Les remplacer par les vraies leçons (497, dépôt des contenus). | Corrigé, pas encore en ligne |
| 5 | Comptes, interrogations et fiches | Les données sont trop pauvres pour essayer. | Des élèves fictifs avec des exercices faits, une classe et des exercices déjà prêts. | Corrigé, pas encore en ligne |
| 6 | Tableau de bord arrêté au 21 décembre | Ce n'est pas une panne : il montre la dernière semaine finie ([UDR-0201](../../decisions/udr/0201-cockpit-de-l-equipe.md)). | Proposition : montrer la semaine en cours. | En attente : « ne change pas le tableau de bord pour le moment » (porteur, 2026-12-29) |
| 7 | Refaire le tableau de bord | La maquette est prête ([fiche](../tableau-de-bord-equipe/fiche.md)). | À valider. | En attente : « ne change pas le tableau de bord pour le moment » (porteur, 2026-12-29) |
| 8 | Moins de rechargements et de clics, grandes fenêtres, le profil d'abord | Interface actuelle gardée ; une fenêtre seulement si elle est strictement nécessaire ([fiche](../fenetres/fiche.md)). | Rien n'a été codé. | En attente, à la demande du porteur |
| 9 | Un agent Claude avec son rôle et un accès MCP | Idée notée ([fiche](../agent-claude/fiche.md)). | Après les tests. | Plus tard |
| 10 | Cours le samedi | Il n'y a pas de cours le samedi. | En tenir compte. | Corrigé, pas encore en ligne |
| 11 | Note et médaille | La note doit venir d'abord, la médaille en récompense. | Revenir sur l'[UDR-0167](../../decisions/udr/0167-medailles-remplacent-notes-et-moyennes.md). | Corrigé, pas encore en ligne |
| 12 | Confirmation entre enseignants | Elle ne doit jamais bloquer. | La garder. | Corrigé, pas encore en ligne |
| 13 | Notifications d'exercices non reçues | Le réglage est éteint par défaut. | Les regrouper, 3 par jour au plus. | Corrigé, pas encore en ligne |
| 14 | Test sur téléphone | Pas encore fait. | Le porteur le fera. | À faire |

## En attente

- [Démonstrations guidées](../demo-guidee/fiche.md).
- [Réviser avec Kora](../revision-avec-kora/fiche.md).
- Prévenir le professeur : noté dans les [démonstrations guidées](../demo-guidee/fiche.md), fiche à écrire.
- Sauvegarde de la production.
- Applications Android et iPhone.
- Passage en production : **aucune mise en production sans un oui explicite du porteur**.

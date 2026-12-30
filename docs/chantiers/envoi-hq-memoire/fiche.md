# Fiche — L'envoi vers HQ ne fait plus manquer Lnclass de mémoire

| | |
|---|---|
| **Type de cycle** | bugfix |
| **Statut** | livré |
| **Ouvert le** | 2026-12-30 |
| **Poids** | normal |

## Problème

Le 30 décembre, à l'ouverture de l'envoi, le premier passage a transmis 184 672 objets (classes, jours de séance). Au deuxième, vers 21 h 32 UTC, l'application a manqué de mémoire et a redémarré. L'envoi a été coupé aussitôt ; aucune donnée n'est fausse.

Cause : l'état déjà envoyé restait entier en mémoire, et chaque passage relisait l'état entier à côté. Les tests n'avaient que quelques classes.

Mesure, avec 180 000 objets fictifs et 384 Mo : avant, 216 Mo gardés après le premier passage et panne au deuxième ; après, moins de 85 Mo gardés, et quatre passages réussis même avec 160 Mo.

## Critères d'acceptation

1. Étant donné un état en plusieurs tranches, quand il part, alors chaque tranche est envoyée avant de lire la suivante.
2. Étant donné un état trop long pour quatre minutes, quand le temps est écoulé, alors le passage rend la main sans rien promettre ni fermer de classe, et le suivant n'envoie que le reste.
3. Étant donné les mêmes classes, quand elles sont lues par tranches, alors HQ reçoit exactement le même état.
4. Étant donné une classe effacée, quand tout l'état a été relu, alors HQ la reçoit fermée, comme avant.

## Hors périmètre

- Ce que HQ reçoit : rien ne change dans le contenu des faits.
- La mémoire accordée à l'application.

## Risque

Aucun droit, aucune migration. L'envoi reste coupé en production : le rouvrir demande l'accord du porteur.

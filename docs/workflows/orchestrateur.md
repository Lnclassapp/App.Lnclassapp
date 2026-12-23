# Orchestrateur court

> Une session d'orchestration découpe, lance, arbitre et fusionne ; elle ne code pas. Processus : [`README.md`](README.md). Contrat des sessions lancées : [`contrat-de-session.md`](contrat-de-session.md).

## 1. Une session par vague, ou par jour

La plus courte des deux, jamais un programme entier : une session longue relit tout son passé à chaque tour (86,76 $ mesurés le 2026-11-05 pour un programme). Elle s'arrête aussi à la première compaction du contexte, à 40 commits, ou quand le quota s'épuise.

## 2. L'état est déjà écrit ailleurs

Pas de fichier d'état. Une session qui reprend lit, dans l'ordre :

1. la fiche du chantier, ou la `feuille-de-route.md` du programme : les lots et leur statut ;
2. les PR ouvertes et fusionnées sur GitHub : la branche, l'assigné, le dernier commit, le statut `pr`.

Avant de lancer un lot, l'orchestrateur crée sa branche distante : une branche qui existe est un lot réservé.

## 3. Qui fait quoi

| Travail | Qui | Modèle |
|---|---|---|
| Cadrer, découper, trancher, arbitrer une revue, résoudre un conflit | l'orchestrateur | **Opus** |
| Exécuter un lot | `executant-lot` | **Sonnet** |
| Prouver une PR | GitHub, statut `pr` | aucun |
| Fusionner une PR de routine | `fusionneur` | **Sonnet** |

**Une fusion de routine** : PR vers `Develop`, prête, sans conflit, sans assigné ou assignée à la session, statut `pr` vert sur le dernier commit, aucune revue « changements demandés ». Une condition manque : `fusionneur` rend la main.

Jamais de routine : une PR vers `main`, une PR qui touche des droits, des données de production ou un secret, une PR que le porteur a demandé à voir.

## 4. Fin de session

Le dernier message tient en trois lignes : ce qui est fusionné, ce qui tourne, la prochaine action. Pas de question.

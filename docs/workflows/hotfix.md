# Hotfix

> La production est cassée **maintenant**. Le chemin court du [workflow](README.md) : on répare, puis on comprend.

## Les trois conditions, toutes vraies

1. La production est cassée, ou des données se corrompent à chaque minute.
2. Aucun contournement acceptable.
3. Un ou deux fichiers, aucune migration, aucun nouveau contrat.

Une seule est fausse, ou on hésite : c'est un `/bugfix`.

## Les étapes

1. **Cadrer, trois lignes** dans `docs/chantiers/<slug>/fiche.md` avant de coder : le constat (depuis quand, qui, quoi), l'impact, la cause supposée. Annoncer les fichiers touchés.
2. **Coder** : branche `hotfix/<slug>` depuis `main`, le plus petit diff qui arrête le problème, le test de reproduction si l'incident en laisse le temps. Le diff déborde : on s'arrête et on passe en `/bugfix`.
3. **Livrer** : PR vers `main` (seul cas permis), suite complète verte, fusion par le porteur, puis on rejoue le parcours cassé et un parcours voisin en production.

## Le jour même, sans exception

- **Reporter dans `Develop`** par une PR `main → Develop`, fusionnée avec un commit de fusion, jamais en squash. Sans elle, la livraison suivante s'arrête : `main` a des commits que `Develop` n'a pas.
- **Ouvrir la suite** : `/bugfix <slug>-suivi`, avec la cause complète, le test de reproduction s'il manque, et un ADR si un contrat a bougé.

Le hotfix n'est pas fini tant que ces deux points ne sont pas faits.

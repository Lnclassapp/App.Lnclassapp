# Fiche — Des tests plus légers et stables

| | |
|---|---|
| **Type de cycle** | refactoring |
| **Statut** | livré |
| **Ouvert le** | 2026-12-23 |
| **Poids** | normal |

## Problème

La suite complète a échoué presque une fois sur deux depuis novembre, et la plupart des passages relancés sont devenus verts sans changement. Huit fichiers sur les jeux de données prennent 15 minutes à eux seuls. Les tests d'écran en prennent 38.

## Critères d'acceptation

1. Une PR qui ne touche pas aux jeux de données ne joue aucun de leurs tests ; la suite complète non plus.
2. Chaque lundi, tous ces tests jouent sur `Develop` ; un échec ouvre une issue.
3. Le refus de la production par les jeux de données reste contrôlé à chaque passage.
4. Plus aucun jeu de données ni test de Staging, de Demo ni des environnements de PR, sites disparus.
5. Les tests d'écran qui ont échoué puis réussi sans changement passent sur une machine surchargée.
6. Le tri des tests d'écran montre ce qui perdrait sa couverture, avant tout retrait.
7. Les 64 tests d'écran choisis par le porteur (groupes A, B et C du [tri](https://claude.ai/artifact/6ogUk2VgdET8BjJj7iusRi)) sont retirés ; chaque vérification du groupe B est d'abord entrée dans un test plus rapide.

## Hors périmètre

- Les tests du domaine métier, les contrôles de sécurité et la suite complète avant la production.
- Retirer un test d'écran sans l'accord du porteur sur la liste.
- Le chargement des leçons de Staging dans le domaine (`create_only`).

## Risque

Un jeu de données cassé par un changement du code se voit au plus tard le lundi suivant, ou au déploiement de Develop. Aucun jeu ne va en production.

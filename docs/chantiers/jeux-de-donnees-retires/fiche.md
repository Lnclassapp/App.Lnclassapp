# Fiche — Retirer les jeux de données de Develop et leurs tests

| | |
|---|---|
| **Type de cycle** | refactoring |
| **Statut** | en cours |
| **Ouvert le** | 2026-12-23 |
| **Poids** | risqué (effacement de données de Develop, sans retour) |

## Problème

À chaque déploiement, Develop recevait une fausse école en activité, pour essayer l'application sans vrais élèves. Ces données et leurs tests coûtent plus qu'ils ne servent : le porteur les retire (2026-12-23).

## Les faits : ce que faisait le jeu de données

| Donnée | Contenu |
|---|---|
| Établissements | Trois, fictifs : un lycée public, un collège privé, un grand établissement mixte, avec leurs classes |
| Comptes | Plus de 1 500 élèves, 18 enseignants, 3 directions, au PIN de test ; 3 comptes équipe si un PIN secret était posé |
| Abonnements | Une carte offerte par élève, jusqu'au 31 juillet 2027 ; sans elle, un élève est bloqué après 7 jours |
| Activité | Jusqu'à 12 semaines de devoirs, exercices, notes et lacunes, pour remplir les tableaux de bord |

- Il ajoutait ce qui manquait, sans rien supprimer ni toucher aux comptes de vrais testeurs. Il n'allait jamais en production.
- Les leçons de Develop viennent d'un autre chargement, qui reste.
- Ses tests prenaient environ 10 minutes de calcul, chaque lundi et à chaque PR qui le touchait.
- Les jeux de Staging, de Demo et des sites de PR sont partis le même jour (PR 880 et 884).

## Critères d'acceptation

1. Étant donné un déploiement de Develop, quand il se termine, alors aucun établissement, classe ni compte fictif n'est créé.
2. Les leçons et le référentiel de Develop se rechargent au premier déploiement qui suit la création du compte équipe, puis comme avant.
3. Plus aucun jeu de données, commande ni test de jeu de données dans le dépôt.
4. Au premier déploiement, la base de Develop est vidée entièrement : comptes, équipe et vrais testeurs compris, établissements, classes, activité, leçons, articles, imports et référentiel.
5. Ce déploiement écrit dans son journal une invitation, valable 72 h, pour le numéro de `TEAM_BOOTSTRAP_CONTACT`. Sans cette variable sur Develop, rien n'est vidé : plus personne ne pourrait entrer.
6. Cela ne joue qu'une fois, et que sur Develop : ce qui est créé ensuite reste. Un échec n'efface rien et s'écrit dans le journal du déploiement.
7. En local, un compte élève, enseignant et équipe existe toujours après l'installation.

## Hors périmètre

- Les comptes de base du développement local.

## Risque

L'effacement est irréversible. Il a été répété sur une copie locale complète de l'ancien jeu, leçons comprises : tout part, un second passage ne fait rien, puis le rechargement recrée référentiel et leçons (187 leçons en 100 secondes, arrêté là). Le compte « Agent Claude » de Develop part aussi : il faudra le réinviter.

Les tableaux de bord et le grand établissement ne se testent plus sur des données prêtes : les comptes de test se créent à l'écran, et un élève y est bloqué après 7 jours sans carte.

## Ordre à suivre

1. Poser `TEAM_BOOTSTRAP_CONTACT` (ton numéro, dix chiffres sans espace ni indicatif) dans le `.env` de Develop, sur le VPS.
2. Fusionner : le déploiement vide la base et écrit `Invitation d'amorçage … : /invitations/…` dans le journal du conteneur de Develop.
3. Ouvrir ce lien sur develop.lnclass.com et créer le compte équipe.
4. Relancer un déploiement de Develop : le référentiel et les leçons se rechargent.
5. Retirer `db/seeds/vider_develop.rb`, son appel dans `db/seeds.rb` et son test.

## Questions ouvertes

Aucune. Tranché par le porteur le 2026-12-23 : la base de Develop est vidée entièrement, équipe et leçons comprises.

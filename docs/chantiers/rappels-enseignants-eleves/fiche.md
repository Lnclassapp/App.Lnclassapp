# Fiche — Rappeler l'exercice aux enseignants, et le travail aux élèves

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | cadrage |
| **Ouvert le** | 2026-12-30 |
| **Poids** | normal |

## Problème

L'enseignant ne reçoit aucune notification : s'il oublie de donner l'exercice le jour de son cours, rien ne le lui rappelle. L'élève a déjà sept notifications, mais personne n'a vérifié qu'elles arrivent sur les téléphones depuis le passage à la nouvelle application. Il ne reçoit rien non plus pour revoir le lendemain ce qu'il n'a pas su.

## Critères d'acceptation

**Enseignant**

1. Étant donné un enseignant qui a cours aujourd'hui avec une classe et ne lui a pas donné d'exercice, quand il est 10 h, 14 h ou 19 h à Abidjan, alors il reçoit un rappel qui ouvre l'écran pour le donner.
2. Étant donné un exercice déjà donné aujourd'hui à cette classe, quand l'heure du rappel arrive, alors rien ne part pour elle.
3. Étant donné plusieurs classes sans exercice, quand l'heure arrive, alors un seul rappel part, avec leur nombre.
4. Étant donné un jour sans cours ou un congé de l'école, quand l'heure arrive, alors rien ne part.
5. Étant donné un enseignant qui a coupé les rappels dans son profil, quand l'heure arrive, alors rien ne part.

**Élève**

6. Étant donné un élève abonné, quand un exercice est assigné, qu'une annonce paraît ou qu'un résultat tombe, alors la notification arrive sur son téléphone.
7. Étant donné un devoir à rendre, une interrogation demain, un exercice non terminé ou plusieurs jours d'absence, quand le rappel passe, alors il arrive entre 6 h et 21 h.
8. Étant donné une idée ratée hier pendant une révision, quand le lendemain vient, alors l'élève est invité à la revoir.

**Tous**

9. Étant donné un téléphone verrouillé, quand une notification s'affiche, alors elle ne montre ni nom ni note.

## Hors périmètre

- Les parents et la direction ; WhatsApp et SMS.
- L'heure du cours : Lnclass ne connaît que le jour.
- L'application Android installée depuis un magasin : elle demande un envoi à part.

## Risque

Trop de rappels font couper les notifications. L'enseignant en reçoit trois par jour au plus ; l'élève garde son plafond de dix.

## Écrans

| Écran | Qui le voit | Ce qu'on y fait | Maquette |
|---|---|---|---|
| Profil | enseignant | activer ou couper les rappels | reprend celui de l'élève |
| Réglages des notifications | équipe | une case par nouveau rappel | écran existant |

## Lots

| Lot | Ce que voit l'utilisateur | Dépend de | Commit |
|---|---|---|---|
| **A** | Les sept notifications de l'élève, vérifiées en production sur un vrai téléphone | — | — |
| **B** | Les rappels de 10 h, 14 h et 19 h de l'enseignant, et son réglage | A | — |
| **C** | « Revois l'idée d'hier » pour l'élève | `revision-avec-kora`, lot B | — |

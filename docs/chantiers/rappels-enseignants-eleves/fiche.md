# Fiche — Rappeler l'exercice aux enseignants, et le travail aux élèves

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | en cours |
| **Ouvert le** | 2026-12-30 |
| **Poids** | normal |

## Problème

Si l'enseignant oublie de donner l'exercice le jour de son cours, rien ne le lui rappelle. L'élève a déjà sept notifications, mais personne n'a vérifié qu'elles arrivent encore depuis la nouvelle application. Rien ne l'invite non plus à revoir le lendemain ce qu'il n'a pas su.

## Critères d'acceptation

**Enseignant**

1. Étant donné une classe qui a cours aujourd'hui et n'a pas reçu d'exercice, quand il est 10 h, 14 h ou 19 h à Abidjan, alors l'enseignant reçoit un rappel qui ouvre l'écran pour le donner.
2. Étant donné un exercice déjà donné aujourd'hui, quand l'heure arrive, alors rien ne part pour cette classe.
3. Étant donné plusieurs classes sans exercice, quand l'heure arrive, alors un seul rappel part, avec leur nombre.
4. Étant donné un jour sans cours, un congé ou des rappels coupés dans le profil, quand l'heure arrive, alors rien ne part.

**Élève**

5. Étant donné un élève abonné, quand un exercice, une annonce ou un résultat paraît, alors son téléphone le prévient.
6. Étant donné un devoir à rendre, une interrogation demain, un exercice non terminé ou une longue absence, alors le rappel arrive entre 6 h et 21 h.
7. Étant donné une idée ratée hier en révision, alors l'élève est invité à la revoir.

**Tous**

8. Étant donné un téléphone verrouillé, alors la notification ne montre ni nom ni note.

## Hors périmètre

- Parents et direction ; WhatsApp et SMS.
- L'heure du cours : Lnclass ne connaît que le jour.
- L'application Android d'un magasin.

## Risque

Trop de rappels font couper les notifications : trois par jour au plus pour l'enseignant, dix pour l'élève.

## Écrans

| Écran | Qui le voit | Ce qu'on y fait | Maquette |
|---|---|---|---|
| Profil | enseignant | activer ou couper les rappels | reprend celui de l'élève |
| Réglages des notifications | équipe | une case par nouveau rappel | écran existant |

## Lots

| Lot | Ce que voit l'utilisateur | Dépend de | Commit |
|---|---|---|---|
| **A** | Les sept notifications de l'élève, vérifiées en production sur un vrai téléphone | — | relu dans le code et les tests ; reste l'essai du porteur sur un vrai téléphone |
| **B** | Les rappels de 10 h, 14 h et 19 h de l'enseignant, et son réglage | A | livré par la PR de `claude/rappels-enseignants-lot-b` |
| **C** | « Revois l'idée d'hier » pour l'élève | `revision-avec-kora`, lot B | — |

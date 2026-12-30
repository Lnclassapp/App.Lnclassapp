# Fiche — Réviser avec Kora

| | |
|---|---|
| **Type de cycle** | `feature` |
| **Statut** | `cadrage` |
| **Ouvert le** | 2026-12-29 |
| **Poids** | normal |

> Pour plus tard : à coder après la mise en ligne de l'application TypeScript et les essais du porteur.

## Problème

Pour réviser une leçon, l'élève doit lire toute la fiche de révision. Il veut l'essentiel en moins de 10 à 15 minutes, sur son téléphone. La promesse : « Ta leçon révisée en 10 minutes ».

## Critères d'acceptation

1. **Étant donné** une leçon dont les questions sont validées, **quand** l'élève ouvre la leçon, **alors** il voit le bouton « Réviser avec Kora », à côté de la fiche de révision, qui reste là.
2. **Étant donné** une révision lancée, **quand** l'élève avance, **alors** Kora pose une dizaine de questions courtes (choix multiples, vrai ou faux), idée clé par idée clé (4 ou 5 idées).
3. **Étant donné** une réponse, juste ou fausse, **quand** elle est envoyée, **alors** Kora l'explique en une phrase tirée de la fiche.
4. **Étant donné** un élève qui bloque, **quand** il se trompe sur une idée, **alors** Kora remontre seulement le passage utile, puis repose une question ; elle passe à la suite quand l'idée est comprise.
5. **Étant donné** la dernière question, **quand** la révision finit, **alors** l'élève lit son bilan : « Tu maîtrises 4 idées sur 5. Revoyons celle-ci demain. »
6. **Étant donné** une question non validée par un enseignant, **quand** un élève révise, **alors** elle ne lui est jamais montrée.
7. **Étant donné** une leçon sans question validée, **quand** l'élève l'ouvre, **alors** le bouton n'apparaît pas.

## Hors périmètre

- Des questions inventées en direct : Lnclass les prépare à l'avance, à partir des fiches.
- La découverte guidée des nouveaux inscrits ([`demo-guidee`](../demo-guidee/fiche.md)).
- Une conversation libre avec Kora.

## Risque

Une question fausse apprend une erreur : d'où la validation par un enseignant, comme pour les exercices. Cette validation est aujourd'hui en pause ([ADR-0073](../../decisions/adr/0073-validation-des-enseignants-en-pause.md)) : il faudra la reprendre, au moins pour ces questions.

## Écrans

À partir de l'entraînement déjà présent dans la fiche ([UDR-0147](../../decisions/udr/0147-je-m-entraine-dans-la-fiche.md), [ADR-0119](../../decisions/adr/0119-entrainement-de-notion-corrige-sans-trace.md)) : le bouton sur la leçon, une question par écran, le passage à relire, le bilan.

## Lots

| Lot | Contenu |
|---|---|
| A | Les questions par idée clé : format, import, validation |
| B | La révision de l'élève : questions, explications, passage à relire |
| C | Le bilan et le rappel du lendemain |

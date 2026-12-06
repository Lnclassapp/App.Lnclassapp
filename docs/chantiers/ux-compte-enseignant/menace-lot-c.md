# Menace — Lot C : correction de la remédiation à faire en classe

> Écrite avant le code (règle CLAUDE.md). Le lot ne lit aucun fichier envoyé par un utilisateur. La seule surface sensible est
> **la correction d'un exercice** (bonne réponse, explication) affichée sur l'écran de suivi d'un devoir, et **le nombre d'élèves
> qui ont une lacune** dans une classe.

## Qui veut quoi

- **Un élève** (parfois un enfant) veut lire la bonne réponse avant de répondre, ou savoir qui a une lacune. Décision du porteur
  du 2026-09-25 : l'élève ne voit jamais la bonne réponse, pas même après sa tentative.
- **Un enseignant d'une autre classe ou d'un autre établissement** veut lire les lacunes d'une classe qui n'est pas la sienne.
- **La direction** lit les classes de son école en lecture seule (ADR-0072 §4.5) : pas les noms, pas les retards.

## Qui peut lire quoi, par quelle policy

| Donnée | Qui | Policy, dans l'ordre |
|---|---|---|
| L'écran de suivi du devoir | enseignant de la classe, équipe | `FollowAssignmentPolicy` (élève, autre enseignant, direction : 403) |
| Le nombre d'élèves qui ont la lacune de la fiche | enseignant de la classe, équipe | `ReadClassroomPolicy` : `show_roster` (ADR-0101 §4.4) ; faux, la query ne lit rien |
| La correction de l'exercice proposé | enseignant, équipe | `RevealAnswersPolicy` sur **l'exercice proposé** (pas sur le devoir) |

## Attaques et réponses

| # | Attaque | Ce qui l'arrête | Preuve |
|---|---|---|---|
| M1 | Un élève ouvre l'adresse du suivi pour lire la correction | 403 de `FollowAssignmentPolicy` avant toute lecture ; le corps de la réponse ne contient ni le titre de l'exercice proposé, ni son explication | `assignment_follow_ups_controller_test.rb` (« M1 ») ; `reveal_answers_policy_test.rb` |
| M2 | La correction est lue alors que la policy la refuse (oubli futur) | `ClassRemediationQuery` ne lit **aucune** correction : elle rend un titre, des nombres et le « piège » de la fiche. Le contrôleur lit les questions avec `reveal: true` **seulement** si `RevealAnswersPolicy` réussit, sinon la section disparaît tout entière (jamais une demi-section) | test « M2 » (policy refusée par un double : aucune correction dans la page) |
| M3 | Un enseignant d'une autre classe lit les lacunes d'une classe voisine | La query reçoit `show_roster` de `ReadClassroomPolicy` ; une classe d'un autre enseignant ou d'une autre école : 403 avant la query | tests « M1 » (autre enseignant, direction) ; `class_remediation_query_test.rb` (`show_roster: false` : rien) |
| M4 | Lire les lacunes d'élèves partis ou anonymisés | `ClassroomGapsQuery` compte les élèves **présents** seulement (ADR-0079 §4.4) ; l'écran ne nomme aucun élève dans la remédiation | `class_remediation_query_test.rb` (élève parti) |
| M5 | Le titre de l'exercice proposé, sa question ou son explication (texte de contenu) injecte du HTML | Tout est imprimé échappé (`<%= %>`) ; les énoncés passent par `strip_tags`, jamais `raw` ni `html_safe` ; l'explication est affichée telle quelle, échappée | revue des vues ; `_correction.html.erb`, `_remediation.html.erb` |
| M6 | Le filtre `?filter=` sert à injecter un symbole (`to_sym` sur entrée libre) | Liste blanche (`FILTERS.find`) ; un filtre inconnu, un tableau ou un hash sont ignorés | test « an unknown filter » |

## Ce que le lot ne fait pas

- Aucune écriture : pas de bouton, pas de route, pas de migration ; l'enseignant lit et corrige au tableau.
- Aucune IA : l'exercice est déjà écrit et publié dans la banque de la même fiche.
- L'exercice du devoir n'est jamais proposé (la classe vient de le rendre).

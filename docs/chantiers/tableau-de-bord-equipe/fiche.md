# Fiche — Un tableau de bord d'équipe à jour, qui dit quoi faire

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | en attente — le porteur garde le tableau de bord actuel pour le moment (2026-12-29) |
| **Ouvert le** | 2026-12-29 |
| **Poids** | normal |

## Problème

Mots du porteur (dictés le 2026-12-29, abrégés) : « On a une semaine de décalage. La dernière date, c'est le 21 décembre, alors qu'on est au 29. Ça ne me permet pas de voir les données en temps réel. On va retravailler l'expérience du dashboard. »

La cause : le Cockpit s'ouvre exprès sur la dernière semaine finie, du 21 au 27 décembre, et n'écrit que son lundi. Ce n'est pas une panne : c'est un choix écrit ([UDR-0201](../../decisions/udr/0201-cockpit-de-l-equipe.md)), à revoir.

À reprendre **après** les tests de la version d'essai (porteur, 2026-12-29), et quand le passage à TypeScript rouvre les nouveautés, aujourd'hui [en pause](../migration-typescript/fiche.md).

## Ce qui existe

- L'accueil et l'onglet Activité montrent déjà la journée en cours. Le Cockpit, non.
- La semaine est racontée à trois endroits, avec trois dates et deux façons de compter les élèves.
- Un brouillon du 23 décembre propose cinq entrées et un écran « Aujourd'hui » : une seule liste de choses à faire, un bouton par tâche.
- La caisse est déjà en place. Au téléphone, elle est rangée sous « Plus ».
- « À traiter » connaît trois sortes de tâches : message signalé, enseignant en attente, demande de suppression. Un enseignant qui demande de l'aide écrit sur WhatsApp : l'application ne garde pas son message.

## Proposition

1. **Des dates justes.** Le Cockpit s'ouvre sur « Cette semaine · du lundi 28 à aujourd'hui, 14 h 05 ». Les semaines finies s'écrivent « du 21 au 27 décembre ».
2. **Une seule vérité.** Accueil, Cockpit et Activité comptent les élèves de la même façon.
3. **Un écran « Aujourd'hui »**, puis le nouveau menu, d'après le brouillon. Maquette montrée au porteur avant tout code. Les tâches : école en baisse, école sans élève, école inscrite sans classe, enseignant en attente, leçon à relire (fiche `agent-claude`), et celles qui existent déjà.

Les chiffres se relisent chaque minute, seulement si l'écran est ouvert. La semaine en cours se compare à la semaine d'avant, à la même heure. Le verdict « objectif atteint » attend dimanche soir.

Les petites phrases (« Un seul lycée explique presque toute la baisse ») n'existent pas encore. Le serveur les choisit avec des règles simples, écrites et testées ; sans règle qui convient, l'écran ne montre que les chiffres. Sous 30 personnes, on écrit le nombre, jamais un pourcentage.

## Critères d'acceptation

1. Étant donné un mardi, quand l'équipe ouvre le Cockpit, alors elle voit la semaine en cours, ses deux dates et l'heure du chiffre.
2. Étant donné un élève actif lundi et mardi, quand on lit la semaine en cours, alors il compte une seule fois.
3. Étant donné une semaine non finie, quand l'écran compare, alors il compare au même moment de la semaine d'avant et écrit « en cours ».
4. Étant donné une semaine finie, quand on la choisit, alors l'écran écrit son premier et son dernier jour, et ses chiffres n'ont pas changé.
5. Étant donné l'Activité ouverte, quand une minute passe, alors les chiffres se mettent à jour ; écran caché, rien n'est relu.
6. Étant donné le même jour, quand on compare l'accueil, le Cockpit et l'Activité, alors le nombre d'élèves est le même.
7. Étant donné des tâches en attente, quand l'équipe ouvre « Aujourd'hui » à 390 px, alors chaque tâche a un bouton visible sans défiler de côté.
8. Étant donné un enseignant en attente, quand l'équipe l'accepte ou le refuse, alors la tâche disparaît et le journal garde qui a décidé.

## Hors périmètre

- Fonctionnalités, Utilisateurs, Rétention et Contenus en direct : trop lourds à relire chaque minute. Ils restent sur les semaines finies et le disent.
- Chercher une personne par son nom (question de droits), et les entrées « Preuve », « Paris » et « Voix » du brouillon : une fiche à part.
- Un tableau de bord pour la direction ou l'enseignant.

## Risque

- **Lenteur** : le coût de la lecture en direct n'est pas mesuré. On mesure avant de livrer ; un résultat gardé 60 secondes sert à toute l'équipe.
- **Chiffre mal lu** : un début de semaine paraît toujours bas. D'où « en cours » et la comparaison à la même heure.
- **Vacances** : une semaine de congés doit être signalée, sinon la baisse inquiète pour rien.

## Lots

Ordre : 0 seul, puis A et B ensemble, puis C après la maquette. Chemins des lots A à C dans `js/apps/lnclass/src/` ; ceux qui commencent par `test/` sont dans `js/apps/lnclass/`.

### Lot 0 — Dates, textes et pièces partagées · à faire
- **Fichiers** : `config/locales/teams/{homes,dashboards}.fr.yml`, `config/locales/teams/cockpit/` ; `js/packages/domain/src/analytics/` ; dans `js/apps/lnclass/src/` : `contracts/teams/{homes,dashboards}.ts`, `contracts/teams/cockpit/{base,activities}.ts`, `server/api/teams/cockpit/base.ts`, `server/infrastructure/analytics/queries/`, `web/screens/teams/cockpit/{header,week-picker,tabs}.tsx`, `web/screens/teams/cockpit-helper.ts` ; UDR qui révise l'UDR-0201
- **Dépend de** : —
- **Critères** : 2, 4

### Lot A — Le Cockpit sur la semaine en cours · à faire
- **Fichiers** : `server/api/teams/dashboards.routes.ts`, `server/infrastructure/analytics/repositories/{cockpit,weekly-actives}-read-repository.ts`, `web/screens/teams/dashboards/`, `web/screens/teams/cockpit/cockpit/`, `test/web/teams/cockpit-semaine.test.tsx`
- **Dépend de** : lot 0
- **Critères** : 1, 3

### Lot B — L'Activité se met à jour seule · à faire
- **Fichiers** : `server/api/teams/cockpit/activities.routes.ts`, `server/infrastructure/analytics/repositories/activity-read-repository.ts` (requête du jour à alléger d'abord), `web/screens/teams/cockpit/activities/`, `test/web/teams/cockpit-activity-dates.test.tsx`
- **Dépend de** : lot 0
- **Critères** : 5

### Lot C — « Aujourd'hui » et le menu · à faire, après la maquette
- **Fichiers** : `server/api/teams/homes.routes.ts`, `web/screens/teams/homes/`, `web/screens/teams/team-home-helper.ts`, `web/lib/navigation.ts`, `test/web/teams/accueil-equipe.test.tsx`
- **Dépend de** : lots A et B, et lots 1 et 2 de la fiche `fenetres` (mêmes écrans)
- **Critères** : 6, 7, 8

## Choix faits

À revoir si le porteur le souhaite.

- **Menu** : quatre entrées, avec ce qui existe déjà : Aujourd'hui, Cockpit, Écoles, Contenus. Le reste va sous « Outils ». « Preuve » et « Paris » viendront quand leurs écrans seront prêts.
- **Point de départ** : le brouillon du 23 décembre, livré par étapes.

## Questions ouvertes

- [ ] 2026-12-29 · Le Cockpit s'ouvre-t-il sur la semaine en cours ? — options : semaine en cours, dernière semaine finie ; recommandé : semaine en cours

# PRD — Cockpit : onglet « Activité »

> Les specs sont figées ici. Toute évolution après la phase 3 se fait par modification explicite de ce fichier, pas par improvisation dans le code.

## 1. Contexte

Le Cockpit ne montre que des semaines closes ([memo](memo.md)). L'onglet « Activité » donne à l'équipe l'activité du jour en direct, les actifs par jour, sur 7 et 30 jours glissants (DAU, WAU, MAU) sur une période choisie, et la rétention à J+n d'une cohorte d'inscription, élèves et enseignants. Il lit des agrégats calculés la nuit ; seul le jour en cours se lit dans le journal brut.

## 2. Acteurs et permissions

| Acteur | Peut | Ne peut pas |
|---|---|---|
| Team (tout sous-rôle) | Ouvrir `/teams/dashboard/activity`, choisir la période, le rôle, l'établissement et la cohorte | Voir des noms ou des comptes (l'onglet ne montre que des nombres) |
| SchoolStaff (direction), Teacher, Student | — | Ouvrir l'onglet : page introuvable (404) |
| Visiteur non connecté | — | Ouvrir l'onglet : renvoyé à la connexion, comme tout écran de l'équipe |
| Parent | — (pas de compte) | — |

Règle : la policy du Cockpit (`ReadCockpitPolicy`, équipe seule), refus rendu en 404.

## 3. Parcours utilisateur

### Définitions (une seule par rôle, partagées avec le Cockpit)

- **Élève actif un jour** : au moins un « jour actif » au journal ce jour-là (lecture, réponse, exercice terminé).
- **Enseignant actif un jour** : au moins un fait de l'activité enseignante du Cockpit ce jour-là (jour actif, suivi consulté, relance envoyée).
- **Direction active un jour** : au moins un fait au journal ce jour-là, quel qu'il soit (option prudente, `journal.md` § À trancher).
- **DAU** d'un jour : comptes actifs ce jour. **WAU** d'un jour : comptes actifs au moins une fois sur les 7 jours finissant ce jour (inclus). **MAU** : idem sur 30 jours. Les jours sont ceux d'Abidjan (UTC).
- **Ratio DAU/MAU** d'une période : DAU moyen de la période ÷ MAU du dernier jour clos de la période, en %.
- **Rétention à J+n** d'une cohorte : part des inscrits de la cohorte actifs le n-ième jour après leur propre jour d'inscription.

### Chemin nominal

1. Un membre de l'équipe ouvre le Cockpit et choisit l'onglet « Activité » (`/teams/dashboard/activity`).
2. **Aujourd'hui** (toujours affiché, quel que soit la période) : cinq tuiles — élèves actifs, enseignants actifs, directions actives, inscriptions, exercices terminés — chacune avec « hier à <h> h : n » et « J-7 à <h> h : n » et la variation en texte (signe et flèche). Filtres rôle et établissement appliqués (une tuile hors du rôle choisi n'est pas affichée).
3. **Actifs sur la période** : sélecteur (Aujourd'hui · Hier · 7 jours · 30 jours · 90 jours · Plage libre « du … au … »), filtres rôle (Tous · Élèves · Enseignants · Directions) et établissement. Par défaut : 30 jours, tous rôles, tous établissements.
4. Trois tuiles DAU (moyen sur la période), WAU et MAU (au dernier jour clos de la période, « au <date> »), et le ratio DAU/MAU ; une courbe jour par jour de DAU, WAU et MAU ; aujourd'hui, s'il est dans la période, n'entre que dans la courbe DAU, marqué « en cours ».
5. **Rétention à J+n** : bascule Élèves / Enseignants ; cohorte « inscrits du … au … » (par défaut les 7 jours finissant 31 jours avant hier) ; taille de la cohorte ; J1, J2, J7, J14, J30 en % ; courbe J0 → J30 (J0 = 100 %). Le filtre établissement s'applique (établissement d'inscription).
6. Pied : « Décision permise : … ».

### Chemins alternatifs et erreurs

| Situation | Comportement attendu |
|---|---|
| Compte hors équipe | 404 |
| `period` inconnu, tableau, hash | 30 jours |
| Plage libre : date illisible ou manquante | 30 jours |
| Plage libre : `from` > `to` | dates remises dans l'ordre |
| Plage libre de plus de 366 jours | `from` ramené à `to` − 365 |
| Plage libre dans le futur | `to` ramené à aujourd'hui |
| Période avant le premier jour agrégé | bornée au premier jour agrégé ; « mesuré depuis le … » |
| Jour de la période pas encore agrégé (cumul en retard) | point absent de la courbe ; « Chiffres arrêtés au … » dans l'en-tête |
| Hier ou J-7 non agrégé | « — » à la place du chiffre de comparaison, pas de variation |
| `role` inconnu | Tous |
| `school` inconnu, supprimé ou mal formé | Tous les établissements |
| Cohorte sans inscrit | « Aucun inscrit sur cette période », pas de courbe |
| Jn pas encore atteint par tous les jours de la cohorte | « — » (jamais 0 %) |
| Cohorte : date illisible, futur, plage > 31 jours | cohorte par défaut ; plage ramenée à 31 jours |
| Erreur de base de données sur un bloc | ce bloc affiche l'erreur (`_frame_error`), les autres s'affichent, statut 500 |

## 4. Critères d'acceptation

```gherkin
Fonctionnalité: Onglet Activité du Cockpit

  Scénario: l'onglet est réservé à l'équipe
    Étant donné un compte direction, enseignant ou élève connecté
    Quand il ouvre /teams/dashboard/activity
    Alors il reçoit une page introuvable (404)

  Scénario: l'onglet apparaît dans la barre du Cockpit
    Étant donné un membre de l'équipe connecté
    Quand il ouvre n'importe quel onglet du Cockpit
    Alors la barre d'onglets contient « Activité » qui mène à /teams/dashboard/activity
    Et sur l'onglet Activité, « Activité » porte aria-current="page"

  Scénario: actifs du jour par rôle, en direct
    Étant donné 3 élèves avec un jour actif aujourd'hui, dont un deux fois
    Et 1 enseignant avec un suivi consulté aujourd'hui
    Et 1 direction connectée aujourd'hui
    Quand l'équipe ouvre l'onglet Activité
    Alors « Élèves actifs » vaut 3, « Enseignants actifs » 1, « Directions actives » 1
    Et ces chiffres ne dépendent pas du cumul nocturne

  Scénario: inscriptions et exercices du jour
    Étant donné 2 inscriptions élèves et 1 inscription enseignant aujourd'hui, et 4 exercices terminés
    Quand l'équipe ouvre l'onglet Activité
    Alors « Inscriptions » vaut 3 et « Exercices terminés » vaut 4

  Scénario: comparaison à hier et J-7 à la même heure
    Étant donné qu'il est 14 h 20 à Abidjan
    Et que l'agrégat d'hier compte 5 élèves actifs à la fin de 14 h et 9 sur la journée
    Et que l'agrégat de J-7 compte 2 élèves actifs à la fin de 14 h
    Quand l'équipe ouvre l'onglet Activité
    Alors la tuile élèves affiche « hier à 14 h : 5 » et « J-7 à 14 h : 2 »

  Scénario: comparaison sans jour agrégé
    Étant donné qu'hier n'est pas encore agrégé
    Quand l'équipe ouvre l'onglet Activité
    Alors la comparaison à hier affiche « — » et aucune variation

  Scénario: le cumul nocturne calcule DAU, WAU et MAU
    Étant donné un élève actif le 1er, le 5 et le 20 d'un mois, et un enseignant actif le 20
    Quand le cumul du 20 tourne
    Alors pour le 20, tous établissements, élèves : DAU 1, WAU 1, MAU 1 ; enseignants : DAU 1
    Et pour le 6, élèves : DAU 0, WAU 1, MAU 1
    Et le cumul rejoué donne les mêmes lignes

  Scénario: le total tous établissements ne double pas un élève qui a changé d'établissement
    Étant donné un élève actif le même mois dans l'établissement A puis dans B
    Quand le cumul tourne
    Alors MAU vaut 1 pour A, 1 pour B et 1 pour tous les établissements

  Scénario: série horaire cumulée
    Étant donné un élève actif à 9 h 10 et un autre à 15 h 40 le même jour
    Quand le cumul de ce jour tourne
    Alors le cumul des actifs vaut 0 à la fin de 8 h, 1 à la fin de 9 h et 2 à la fin de 15 h

  Scénario: période et courbe
    Étant donné des agrégats sur les 30 derniers jours
    Quand l'équipe choisit « 7 jours »
    Alors la courbe a 6 points de DAU, WAU et MAU (les 6 jours clos agrégés)
    Et aujourd'hui, jour en cours, est un cercle sur la seule courbe DAU
    Et les tuiles disent DAU moyen, WAU et MAU au dernier jour clos, et le ratio DAU/MAU

  Scénario: plage libre hostile
    Quand l'équipe ouvre l'onglet avec period=custom, from=2026-13-40, to=[]
    Alors la période affichée est « 30 jours » et la page répond 200

  Scénario: plage libre inversée et trop longue
    Quand l'équipe demande du 2026-12-01 au 2025-01-01
    Alors la période est du 2025-12-01 au 2026-12-01 (366 jours au plus, dans l'ordre)

  Scénario: filtre rôle et établissement
    Étant donné des actifs dans les établissements A et B
    Quand l'équipe filtre sur l'établissement A et le rôle Enseignants
    Alors les tuiles et la courbe ne comptent que les enseignants de A
    Et l'adresse porte l'identifiant public de A, jamais son identifiant interne

  Scénario: établissement inconnu
    Quand l'équipe ouvre l'onglet avec un identifiant d'établissement inconnu
    Alors les chiffres sont ceux de tous les établissements

  Scénario: rétention à J+n des élèves
    Étant donné une cohorte de 4 élèves inscrits le même jour, 2 actifs à J1, 1 à J7
    Quand l'équipe choisit cette cohorte, population Élèves
    Alors J1 vaut 50 %, J7 25 % et la taille 4
    Et J30 affiche « — » tant que la cohorte ne l'a pas atteint

  Scénario: rétention à J+n des enseignants
    Étant donné 2 enseignants inscrits le même jour, 1 ayant consulté un suivi à J2
    Quand le cumul a tourné et l'équipe choisit cette cohorte, population Enseignants
    Alors J2 vaut 50 %

  Scénario: cohorte vide
    Quand l'équipe choisit une cohorte sans inscrit
    Alors le bloc affiche « Aucun inscrit sur cette période » et pas de courbe

  Scénario: effacement d'un compte enseignant
    Étant donné un enseignant avec un fait de rétention
    Quand son compte est supprimé
    Alors son fait de rétention est effacé

  Scénario: un bloc en échec n'éteint pas les autres
    Étant donné que la lecture de la rétention échoue
    Quand l'équipe ouvre l'onglet
    Alors le bloc Rétention affiche l'erreur, les blocs Aujourd'hui et Actifs s'affichent, statut 500

  Scénario: budget
    Étant donné le jeu de mesure à 1 M d'événements, 90 jours
    Quand l'équipe ouvre l'onglet sur 90 jours, tous établissements
    Alors chaque bloc répond en moins de 400 ms à froid et la page fait au plus 15 requêtes
```

## 5. Modélisation préliminaire

| Couche | Éléments prévus |
|---|---|
| Domaine | `Entities::Analytics::ActivityPeriod` (presets, plage libre, bornes), `Entities::Analytics::ActivityRules` (définitions par rôle, pas de rétention J1, J2, J7, J14, J30), port `Ports::Analytics::ActivityReadPort` (aujourd'hui, série quotidienne, rétention à J+n, établissements filtrables), use case `UseCases::Analytics::BuildActivity` (policy du Cockpit) |
| Infrastructure | migrations `analytics_daily_actives` et `analytics_teacher_facts` ; `Orm::AnalyticsDailyActive`, `Orm::AnalyticsTeacherFact` ; query `Queries::Analytics::RollupDailyActives` (appelée par le job nocturne existant) ; `Repositories::Analytics::ActivityReadRepository` ; effacement étendu |
| Delivery | route `GET teams/dashboard/activity` → `Teams::Cockpit::ActivitiesController#show` |
| UI | `teams/cockpit/activities/show` et ses partials, entrée dans `_tabs`, clés `fr.yml` |

## 6. Décisions rattachées

- ADR-XXXX-agregat-d-activite-quotidienne — nouvel agrégat quotidien (DAU, WAU, MAU et séries horaires) et fait par enseignant ; amende ADR-0151 §4.2 et §4.6.
- UDR-XXXX-cockpit-onglet-activite — l'écran ; amende UDR-0201 (huitième onglet).
- ADR-0151 (journal d'usage), ADR-0154 (événements d'usage v2, enseignant actif), ADR-0051 (SVG serveur), UDR-0201 (Cockpit).

## 7. Mesures

| Métrique | Avant | Cible | Après |
|---|---|---|---|
| Temps par bloc, 90 jours, tous établissements, 1 M d'événements, à froid | — (n'existe pas) | ≤ 400 ms | mesuré le 2026-12-10 (`script/perf/cockpit_activite.rb`, base de test, cache chaud, 3 passes, médiane / max) : Aujourd'hui tous 83 / 83 ms (1 établissement 19 / 22) ; hier et J-7 à l'heure < 1 / 1,3 ; DAU-WAU-MAU 90 j 1,7 / 5,8, 366 j 3,1 / 3,9 ; liste des établissements actifs 47 / 60 ; rétention 47 / 48. Tous sous 400 ms. Volume chargé : 2 197 098 lignes d'agrégats (2 000 établissements x 3 rôles x 366 jours + « tous »), 150 000 événements du jour (et non 1 M : le journal du jour est le seul lu), 20 000 faits élèves ; pas de mesure à froid (disque) |
| Requêtes SQL de la page | — | ≤ 15 | à mesurer |
| Durée du cumul nocturne d'un jour (nouvel agrégat) | — | < 30 s au volume haut | à mesurer |

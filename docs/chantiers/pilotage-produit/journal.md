# Journal — Pilotage produit

> Rempli **pendant** le chantier, pas reconstitué à la fin.

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-12-08 | Nouveau slug `pilotage-produit` au lieu de `pilotage-equipe` | `pilotage-equipe` est un chantier livré (V4) | non |
| 2026-12-08 | Périmètre étendu à tous les rôles (élève, enseignant, direction, équipe, invité) ; tableaux de bord réservés à l'équipe | Demande du porteur transmise par la session d'orchestration | non |
| 2026-12-08 | Le tableau AARRR devient le Cockpit, même adresse, même journal ; pas de second écran | Éviter deux écrans de pilotage (leçon de Pilotage + Croissance) | à venir (UDR) |
| 2026-12-08 | Relevé de l'équipe en local (`bin/jeu-standard`, compte de développement fictif) | Staging exige le code à six chiffres ; la production n'a pas été ouverte | non |

## À trancher

- [ ] 2026-12-08 · pilotage-produit · **🔴 BLOQUANT, non réversible (données d'élèves mineurs)** : écrire pour les **élèves** des événements de comportement hors apprentissage (`help_requested`, `feature_interest`, `empty_state_seen`, et `correction_opened`) ? L'ADR-0049 n'autorise que des faits métier sans consentement ; la loi ivoirienne n° 2013-450 (ARTCI) s'applique ; avis juridique non obtenu. — appliqué : **arrêt sur ce point**, ces événements ne sont prévus que pour les adultes (enseignant, direction, équipe) ; autres : (a) les écrire aussi pour les élèves sous les mêmes règles (identifiant interne, aucune propriété libre), (b) les écrire pour les élèves **sans** `user_id` (compte agrégé par jour et par écran, aucune cohorte possible), (c) jamais pour les élèves ; recommandé : **(b)**, qui répond aux décisions produit (quel écran fait appeler à l'aide, quelle porte attire) sans profil individuel d'un mineur.
- [ ] 2026-12-08 · pilotage-produit · North Star — appliqué : **élèves apprenants de la semaine** (≥ 1 exercice terminé, lundi–dimanche, Abidjan) avec contre-mesure « enseignants actifs » ; autres : classes actives, exercices terminés par semaine ; recommandé : élèves apprenants.
- [ ] 2026-12-08 · pilotage-produit · Définition d'« enseignant actif » (et de son `active_day`) — appliqué : devoir donné **ou** suivi consulté **ou** relance envoyée ; autres : devoir donné seul (définition actuelle) ; recommandé : élargie. Change les chiffres passés de la rétention enseignants : à annoncer dans l'écran (« mesuré depuis le … »).
- [ ] 2026-12-08 · pilotage-produit · Calendrier des vacances scolaires — appliqué : nouvelle donnée du référentiel, saisie par l'équipe chaque année ; autres : calendrier écrit dans le code, ou aucun marquage ; recommandé : référentiel.
- [ ] 2026-12-08 · pilotage-produit · Ordre des vagues — appliqué : V1 Cockpit + rétention + entonnoir enseignant + établissements + événements P1 ; V2 fonctionnalités + contenus + accueil équipe + événements P2 ; V3 accueils enseignant, élève, direction ; V4 support et santé technique (ADR) ; autres : commencer par les accueils (gain utilisateur immédiat) ; recommandé : V1 d'abord, parce que les accueils se mesurent avec les événements de V1.
- [ ] 2026-12-08 · pilotage-produit · Objectifs chiffrés hebdomadaires (YC : 5 à 7 % par semaine) — appliqué : objectif saisi par l'équipe chaque lundi, affiché avec l'écart ; autres : objectif calculé (+5 %) ; recommandé : saisi.
- [ ] 2026-12-08 · pilotage-produit · Décisions D1 (carte « Ton prochain exercice » en tête de l'accueil élève), D3 (plus de rouge chez la direction) et D5 (fin du filet orange / violet) de l'audit du 2026-10-07 — appliqué dans les maquettes ; recommandé : valider les trois.

## Retouches

- …

## Ce qui a dérapé

- L'adresse `app-staging.lnclass.com` de la skill `prod-agent` ne répond pas depuis la session ; `staging.lnclass.com` et `develop.lnclass.com` répondent. Les comptes du jeu standard sont en `01/05/07 0000 00xx` à partir du 11e (`0100000010`…), pas les numéros de l'ancien jeu de démonstration.
- `ycombinator.com` et `paulgraham.com` ne sont pas joignables depuis l'environnement : sources recoupées par la recherche web, à relire à la source.

## Ce qu'on a appris sur la codebase

- Les 27 événements de l'ADR-0151 ont chacun un écrivain dans `app/` (vérifié par recherche).
- L'écran AARRR est vide sur Develop et en local : le jeu standard ne rejoue ni `analytics:backfill` ni le cumul nocturne.
- `/teams/imports/new` sans `kind` répond « page introuvable » (voulu : `require_known_kind`).

## Corrections relevées en passant (hors chantier)

| Quoi | Où | Cycle proposé |
|---|---|---|
| Markdown brut (`**informe**`) dans « Erreur fréquente » de la remédiation | Suivi d'un devoir, enseignant | `/bugfix` |
| « Ma classe » affiche « Rien à faire pour l'instant » (règle 2 de Wave) | Élève | `/retouche` ou vague 3 |
| Fiche de révision : 3,3 s à l'ouverture | Élève | `/optimize` |
| Annonce « bienvenue sur Lnclass — preparer » : majuscule et accent | Contenu des annonces | correction dans l'écran Annonces |
| Bouton « Croissance » de l'accueil équipe = même écran que « Tableau de bord » | Équipe | vague 2 (accueil équipe) |

## Dette laissée derrière

| Quoi | Pourquoi reporté | Chantier de suivi |
|---|---|---|
| Sondage de product-market fit (enseignants) | P3, adultes seulement | à ouvrir |
| Rejouer le journal sur le jeu standard | Hors cadrage ; condition de recette | Lot 0 de la vague 1 |

## Clôture

| | |
|---|---|
| **Livré le** | |
| **PR** | |
| **ADR produits** | |
| **UDR produits** | |

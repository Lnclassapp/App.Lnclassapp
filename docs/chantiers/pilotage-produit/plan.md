# Plan d'exécution — Pilotage produit (proposé, non figé)

> Le plan se fige avec le PRD, après les réponses du porteur (`journal.md` § À trancher). Le volume dépasse une session (40 commits) : **4 vagues**, chacune un chantier ou une session d'orchestration, un lot vertical par écran ou par rôle. Portes de sortie : celles de [`feature.md`](../../workflows/feature.md), plus : chaque lot montre son écran sur le jeu standard **avec le journal rejoué** (captures 390 px et ordinateur).

## Graphe

```
Vague 1 (équipe : savoir si l'on grandit)
  Lot 0 — socle : noms d'événements P1 + contrainte CHECK, use case RecordView, routes « enregistrer puis rediriger »,
          semaine scolaire et calendrier des vacances (référentiel), active_day enseignant, onglets du Cockpit (routes, nav),
          reprise du journal dans le jeu standard, ADR « événements d'usage v2 », UDR « cockpit »
    ├─► Lot A — Cockpit de la semaine
    ├─► Lot B — Rétention par cohorte (élèves, enseignants)
    ├─► Lot C — Entonnoir enseignant → classe → élèves → 1er exercice
    ├─► Lot D — Santé des établissements (lien CRM)
    └─► Lot E — Écriture des événements P1 dans les use cases enseignant et direction

Vague 2 (équipe : où investir)
  Lot 0 — événements P2 (adultes ; élèves selon la décision bloquante), agrégats par fonctionnalité
    ├─► Lot F — Usage des fonctionnalités
    ├─► Lot G — Contenus
    └─► Lot H — Accueil de l'équipe (« À traiter », pouls, recherche globale)

Vague 3 (utilisateurs : une action par accueil) — une UDR par rôle d'abord
    ├─► Lot I — Accueil enseignant (« À faire aujourd'hui », liste de démarrage)
    ├─► Lot J — Accueil élève (« Ton prochain exercice », « Ma classe » sans cul-de-sac)
    └─► Lot K — Accueil direction (adoption des enseignants)

Vague 4 (fiabilité)
  ADR « mesure de santé technique »
    └─► Lot L — Support et santé
```

## Décisions ouvertes

Toutes dans `journal.md` § À trancher. **Bloquante** pour la vague 2 seulement (événements de comportement des élèves) ; la vague 1 n'en dépend pas.

## Vérification de collision

Fichiers partagés de la vague 1 (routes équipe, navigation, définitions d'événements, migration, locales) : tous au Lot 0. Les lots A à D écrivent chacun leur query, leur contrôleur d'onglet et leurs vues ; le Lot E ne touche que des use cases existants (enseignant, direction) et leurs tests.

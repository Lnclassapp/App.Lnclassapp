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

Toutes dans `journal.md` § À trancher. Plus aucune bloquante : le porteur a tranché le 2026-12-09 (comportement des élèves suivi pour tous).

## Vérification de collision

Fichiers partagés de la vague 1 (routes équipe, navigation, définitions d'événements, migration, locales) : tous au Lot 0. Les lots A à D écrivent chacun leur query, leur contrôleur d'onglet et leurs vues ; le Lot E ne touche que des use cases existants (enseignant, direction) et leurs tests.

## Lots avancés à la demande du porteur (2026-12-09)

Lancés en parallèle, une branche et une PR chacun, sans fichier partagé entre eux (sauf X2 et E1 : aucun recouvrement prévu, X2 ne touche ni routes ni use case).

### Lot X1 — Markdown brut dans « Erreur fréquente » (bugfix)
- **Constat** : `**informe**` s'affiche tel quel dans la remédiation du suivi d'un devoir (enseignant).
- **Attendu** : le gras et l'italique sont rendus, sans HTML injectable ; même rendu que la fiche de révision (helper de texte de fiche existant). Vérifier les autres textes de question rendus bruts sur le même écran.
- **Preuve** : un test rouge puis vert sur la vue (pas de `**` dans la page, `<strong>` présent) ; captures 390 et 1440 px.

### Lot X2 — « Ma classe » sans rien à faire (retouche, UDR-0173 règle 2)
- **Constat** : l'élève sans devoir, sans notion à revoir, sans cours ni exercice traité lit « Rien à faire pour l'instant » : cul-de-sac.
- **Attendu** : une carte blanche « Entraîne-toi seul » avec un seul bouton vers l'entraînement ou les cours de son niveau (lien existant, pas de nouveau use case), puis la phrase qui dit que les devoirs de ses enseignants apparaîtront ici. Style Wave (skill `ecrans-wave`).
- **Preuve** : test de vue de l'état vide ; captures 390 et 1440 px.

### Lot X3 — Fiche de révision lente (optimize)
- **Constat** : 3,3 s mesurées depuis le conteneur à l'ouverture de la fiche de révision de l'élève (`/courses/:slug/fiche` → fiche de la leçon, `/student/fiches`), contre 1 s pour les autres écrans.
- **Attendu** : mesure avant/après sur le jeu standard (temps serveur, nombre de requêtes SQL), cause trouvée et corrigée, cible < 1 s serveur ; comportement identique.
- **Preuve** : chiffres avant/après dans la PR ; tests existants verts ; test de nombre de requêtes si un N+1 est corrigé.

### Lot E1 — Événements P1 (ADR-XXXX-evenements-d-usage-v2)
- `followup_viewed`, `reminder_sent`, `class_link_shared`, `school_joined`, `exercise_abandoned` : déclencheurs, clés et propriétés de l'ADR §4.1 ; migration du CHECK ; use case `Analytics::RecordView` ; route « enregistrer puis rediriger » pour la relance et le partage WhatsApp ; copie du lien par l'entrée navigateur existante.
- `active_day` inchangé. `onboarding_step` non créé.
- **Preuve** : tests de l'ADR §7 ; aucun JavaScript de mesure ajouté hors de l'entrée navigateur existante.

### Lot E2 — Suites de la revue sécurité de #822 (feature, Develop e9ad006f)
- `followup_viewed` : clé `view:` + SHA-256 de « acteur:objet:id:jour » (plus d'identifiant public dans la clé, unicité par jour intacte) ; `class_link_shared` copie : `kind: school` réservé à la direction ; `reminder_sent` : `rate_limit` de 10 par minute et par enseignant (429).
- **Preuve** : trois tests rouges puis verts (clé sans `public_id`, refus du genre `school` pour l'enseignant, 11e relance refusée sans écriture).

### Lot E3 — Numéro du devoir dans `followup_viewed` (feature)
- Décision du porteur (2026-12-09) : l'équipe doit savoir quel devoir a été consulté. `Analytics::RecordView` écrit `assignment_id` (identifiant interne, même forme que `reminder_sent`, pour croiser les deux) quand `object` = assignment ; ajouté à la liste fermée de `followup_viewed`. Fiche d'élève inchangée : aucun identifiant d'élève en propriété, clé toujours hachée.
- **Preuve** : propriété présente pour un devoir, absente pour une fiche d'élève (test du use case et du contrôleur).

### Lot E4 — Canal QR de `class_link_shared` (feature)
- Décision du porteur (2026-12-09) : compter l'usage du QR du lien de classe. Le QR est déjà dans la page (fenêtre `#classroom-qr`), aucune requête serveur ne l'affiche : geste compté = l'ouverture de la fenêtre (`modal:opened`), signalée par `share-event#qr` à l'entrée navigateur existante, `channel: "qr"`. `RecordBrowserEvent` accepte `channel` (copy par défaut, qr), mêmes règles d'acteur et de genre que la copie ; clé `share:<user>:<kind>:qr:<jour>`. Propriétés inchangées. L'affiche (`poster`) n'est pas dans ce lot.
- **Preuve** : tests rouges puis verts (use case, contrôleur, Stimulus, vue : l'écoute est sur la seule fenêtre du QR).

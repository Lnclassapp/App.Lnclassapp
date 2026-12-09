# Plan de suivi des événements

> Point de départ : le journal d'événements serveur de l'[ADR-0151](../../decisions/adr/0151-journal-evenements-analytics.md) (contexte borné `analytics`, table `analytics_events`, agrégats quotidiens), livré par le chantier [`dashboard-aarrr`](../dashboard-aarrr/) (PR #740). Ce plan **ne crée pas d'outil** : il ajoute des noms à ce journal, sous les mêmes règles.

## 1. Ce que le produit sait déjà

**Les 27 événements écrits aujourd'hui** (chacun a au moins un écrivain dans `app/`, vérifié le 2026-12-08) :

| Étape | Événements |
|---|---|
| Acquisition | `visit_landed`, `signup_started`, `signup_completed`, `invite_opened`, `referral_signup`, `share_clicked`, `revision_sheet_opened`, `revision_contact_submitted`, `revision_pdf_requested`, `whatsapp_group_clicked` |
| Activation | `classroom_joined`, `lesson_read` (1re lecture), `exercise_started`, `exercise_completed`, `class_created`, `assignment_created`, `notion_practice_started`, `notion_practice_completed` |
| Rétention | `active_day`, `login_succeeded`, `app_opened`, `pwa_installed`, `push_sent`, `push_opened` |
| Revenu | `card_activated`, `card_cancelled`, `remittance_recorded` |

**Ce qui vit dans les tables métier** (lisible en agrégat sans nouvel événement) : réponses question par question (`question_attempts`), séances et statut `abandoned` (`exercise_sessions`), médailles (`exercise_badges`), échecs de connexion (`login_attempts`, avec IP : n'en sortir que des comptes), préférences de notification, demandes de suppression, signalements des Révisions, journal d'audit (~60 use cases, sécurité : ne pas mélanger, ADR-0151 option C).

**Ce qui n'est mesuré nulle part** : ce que l'enseignant **regarde** (suivi d'un devoir, fiche élève) — donc un enseignant qui suit sans donner de devoir paraît inactif ; ses relances WhatsApp ; ses partages du lien de classe ; son démarrage ; l'usage des Révisions (salles) ; les demandes d'aide ; l'intérêt pour les fonctions « Bientôt disponible » ; le parcours d'achat ; la santé technique (latence, erreurs, tâches en échec).

## 2. Règles (reprises de l'ADR-0151, durcies pour les mineurs)

1. **Un fait nommé, jamais une page vue générique.** Pas de `page_viewed`, pas de clic anonyme, pas de chemin d'URL en propriété.
2. **Écrit côté serveur, par un use case** (port `event_log:`), dans la transaction du geste. Un « regard » (consultation) passe par un use case dédié `Analytics::RecordView` appelé par le contrôleur — jamais un `INSERT` dans le contrôleur. Aucun script navigateur (ADR-0049).
3. **Propriétés : identifiants internes, énumérations, nombres.** Interdits : nom, numéro, texte saisi (requête de recherche, message, réponse), IP, agent utilisateur. L'entité le vérifie déjà.
4. **Élèves mineurs : seuls les faits d'apprentissage et d'inscription.** Tout événement qui décrit un **comportement** d'élève hors apprentissage (clic d'aide, intérêt pour une fonction, écran vide vu) attend la décision du porteur — voir `journal.md` § À trancher. Ils sont marqués 🔒 ci-dessous et **ne seront pas écrits pour le rôle élève** avant cette décision.
5. **Dédoublonnage par `dedup_key`** quand le fait est unique par objet ou par jour.

## 3. Événements à ajouter

Priorité : **P1** sert un des 5 écrans prioritaires ; **P2** un écran suivant ; **P3** confort.

| P | Nom | Déclencheur (use case) | Propriétés | Rôle | `dedup_key` | Décision qu'il éclaire |
|---|---|---|---|---|---|---|
| P1 | `followup_viewed` | Ouverture du suivi d'un devoir ou de la fiche d'un élève (`Analytics::RecordView` depuis le contrôleur) | `object` (assignment, student), `classroom_id` | enseignant, direction | `view:<user>:<object>:<id>:<jour>` | Enseignants actifs : compter le suivi, pas seulement le devoir donné |
| P1 | `reminder_sent` | « Relancer les N sur WhatsApp » (lien ouvert via une route serveur qui enregistre puis redirige) | `count`, `assignment_id`, `channel` | enseignant | — | La boucle enseignant → élèves fait-elle rendre les copies ? |
| P1 | `class_link_shared` | Copier le code / le lien, WhatsApp, QR affiché, affiche imprimée | `channel` (whatsapp, copy, qr, poster), `kind` (classroom, school) | enseignant, direction | `share:<user>:<kind>:<channel>:<jour>` | Quel canal remplit les classes ? |
| P1 | `onboarding_step` | Étapes du démarrage enseignant : classes choisies, établissement rejoint, lien partagé, 5e élève inscrit, premier devoir | `step`, `source` | enseignant | `onboard:<user>:<step>` | Où l'enseignant décroche avant sa première classe active |
| P1 | `school_joined` | `JoinSchool` / validation d'une demande d'adhésion | `via` (code, link, request), `decided_by_role` | enseignant | `school:<user>:<school>` | Qualité des canaux d'arrivée des enseignants |
| P1 | `exercise_abandoned` | Passage d'une séance à `abandoned` | `exercise_id`, `answered` (nombre), `assigned` | élève | `abandon:<session>` | Exercices trop longs ou trop durs (écran Contenus) |
| P2 | `correction_opened` | Ouverture du corrigé après une copie | `exercise_id`, `medal` | élève | `corr:<session>` | La boucle d'apprentissage (erreur → corrigé → refaire) existe-t-elle ? |
| P2 | `remediation_assigned` | Remédiation donnée depuis le suivi d'un devoir | `exercise_id`, `classroom_id` | enseignant | `remed:<assignment>:<exercise>` | Valeur pédagogique perçue par l'enseignant |
| P2 | `study_room_created` / `study_room_joined` / `study_room_session_completed` / `study_room_reported` | Use cases des Révisions | `kind` (classe, privée), `size` | élève, enseignant | par salle et membre | Étendre ou retirer les salles de révision |
| P2 | `announcement_published` / `announcement_viewed` | Publication ; première ouverture | `audience`, `has_audio` | équipe, direction, enseignant / tous | `ann:<id>:<user>` | Les annonces sont-elles lues ? |
| P2 | `offline_copy_downloaded` / `offline_copy_synced` | Copie hors ligne | `exercise_id` | élève | par copie | Poids réel du hors-ligne (3G) |
| P2 | `checkout_started` / `subscription_page_viewed` | Parcours d'achat (après la bêta) | `price_xof`, `channel` | élève (payeur : famille) | par jour | Entonnoir de revenu |
| P2 | `push_opted_out` | Désactivation d'un motif | `motive` | tous | par motif | Pression des notifications |
| P2 | `pin_reset_requested` / `pin_reset_completed` | Code secret oublié | `channel` | tous | par jour | Friction de connexion (écran Support) |
| P2 | 🔒 `help_requested` | « Besoin d'aide ? » / « Contacte-nous » (route serveur qui enregistre puis ouvre WhatsApp) | `screen` (nom de route, énuméré) | tous (élève : à trancher) | — | Quels écrans font appeler à l'aide |
| P2 | 🔒 `feature_interest` | Entrée « Bientôt disponible » touchée (S'abonner, Littera, Composa, Devoirs CI) | `feature` | tous (élève : à trancher) | `interest:<user>:<feature>` | Quoi construire ensuite (porte factice) |
| P3 | `staff_invited`, `teacher_removed`, `classroom_archived` | Use cases de la direction | `kind` | direction | par objet | Adoption de l'espace direction |
| P3 | `search_performed` | Recherche d'élève (direction), de compte (équipe), filtre du catalogue | `scope`, `results` (0, 1–5, 6+) — **jamais** la requête | adultes | — | Recherches sans résultat |
| P3 | 🔒 `empty_state_seen` | Écran vide affiché (« Ma classe » sans devoir) | `screen` | tous (élève : à trancher) | par jour | Culs-de-sac du parcours |

**`active_day` change de définition pour l'enseignant** (aujourd'hui : devoir donné seulement) : il compterait aussi `followup_viewed` et `reminder_sent`. Décision réversible, appliquée en proposition — voir `journal.md`.

## 4. Ce qui n'entre pas dans le journal

La **santé technique** n'est pas un fait d'usage : latence par écran (p50, p95), erreurs signalées par `Rails.error`, tâches Solid Queue en échec, échecs d'envoi push, durée du cumul nocturne. Source et stockage à décider par un ADR à part (lecture des journaux Railway, ou table de mesures par route et par heure) : voir `prd.md` §6.

## 5. Où l'émettre dans l'architecture

```
contrôleur (delivery)  ──► use case (domaine) ──► port EventLogPort ──► repository analytics (infrastructure)
   consultation : Analytics::RecordView (nouveau use case, valide le nom et l'objet, n'écrit qu'un événement)
   geste métier : le use case existant ajoute son événement (comme ExerciseCompleted aujourd'hui)
   lien sortant (WhatsApp) : route serveur « enregistrer puis rediriger », pas de JavaScript de mesure
```

Chaque nouveau nom = une ligne dans `Entities::Analytics::Definitions` (propriétés autorisées) + la contrainte `CHECK` de `analytics_events` (migration) : c'est un **amendement de l'ADR-0151** (§4.3), à écrire en phase 2.

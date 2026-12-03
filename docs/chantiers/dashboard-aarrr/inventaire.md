# Inventaire : ce qui est tracké, ce qui est affiché (matière pour un dashboard AARRR)

Faits seulement, aucune proposition. Relevé du 2026-12-02 sur le code (HEAD de `Develop`, PR #737 comprise) et sur https://develop.lnclass.com avec les comptes du jeu standard (rôles élève, enseignant, direction). Captures : dans le dossier de la session, jamais dans le dépôt.

## 1. Ce qui est tracké

Aucune bibliothèque d'analytique (ni ahoy, ni matomo, ni plausible, ni posthog). Le suivi vient des tables métier et de trois traces écrites à la main : `growth_visits`, `signup_attributions`, `referrals`. Les « événements » de la PR #737 ne sont pas une table : `GrowthActivityQuery` les reconstruit à la lecture (signup = `users.created_at`, read = `essential_reads.first_read_at`, start = `exercise_sessions.started_at`, complete = `exercise_sessions.completed_at`).

| Donnée | Où (table.colonne) | Écrite par | Étape AARRR possible | Fiable ? |
|---|---|---|---|---|
| Visite d'arrivée (source, campagne) | `growth_visits.source, campaign, created_at` | `controllers/concerns/growth_arrival.rb:20` | Acquisition | Partielle : 5 pages d'entrée, GET html, non connecté, 1 visite par fenêtre de 30 min ; source hors liste (facebook, tiktok, whatsapp, ecole, linkedin) devient `unknown` ; erreur ActiveRecord avalée |
| Lien visite → élève | `growth_visits.student_id` | `growth_arrival.rb:35`, appelé par `student_registrations_controller.rb:65` | Acquisition → Activation | Volatile : seulement si l'inscription réussit dans la même session de 30 min (cookie `session[:growth_visit]`, non persisté) |
| Source de l'inscription élève (qr, student_invite, teacher_link, code, cold) | `signup_attributions.student_id, classroom_id, source, inviter_id` | `use_cases/classroom/register_student.rb:73` | Acquisition, Referral | Écrite une fois par élève ; dépend de `?s=` / `?i=` gardés en session (`joins_controller.rb:69-82`) |
| Parrainage enseignant (link, sponsor) | `referrals.referrer_id, referee_id, school_id, source` | `register_teacher.rb:119`, `vouch_for_teacher.rb:44` | Referral | Fiable à l'inscription |
| Clic « Partager » (whatsapp, sms, copy, native) | `referral_shares.user_id, channel` | `record_referral_share.rb:23` | Referral | Clic enregistré, pas l'envoi réel ni le résultat |
| Compte créé | `users.created_at, role` | flux d'inscription | Acquisition / Activation | Fiable |
| Lecture d'une notion | `essential_reads.first_read_at, last_read_at` | `record_essential_read.rb:26` | Activation | Fiable (mise à jour à la réouverture) |
| Séance d'exercice | `exercise_sessions` : status (started, completed, abandoned), score_percent, started_at, completed_at, client_copy_id | `exercise_session_repository.rb:34,73`, `close_exercise_session.rb`, `sync_offline_copy.rb` | Activation, Retention | Fiable (contraintes en base) ; le passage à `abandoned` n'a pas été localisé |
| Réponses | `question_attempts.answered_at, correct, response_text` | `exercise_session_repository.rb:58,83,119` | Retention (profondeur) | Fiable |
| Médaille d'une séance | aucune colonne, calculée (`Medals`, `Grading.session_medal` sur `score_percent`) | `queries/assessment/medals.rb:123` | Activation | Dérivée, pas stockée |
| Meilleure médaille par exercice | `exercise_badges.level, awarded_at` (1 ligne par élève et exercice) | `badge_repository.rb:17-21`, `close_exercise_session.rb:68` | Retention, Revenue (valeur perçue) | Fiable à la clôture ; lue surtout en comptage |
| Dernière activité (LastActivity) | aucune colonne : calculée depuis `essential_reads.last_read_at`, `exercise_sessions.started_at/completed_at`, `question_attempts.answered_at` | `push_candidates/last_activity.rb:7-27` | Retention | Dérivée à chaque lecture ; un élève sans activité est absent ; dépend de la rétention des lignes sources |
| Dernière activité d'un compte (CRM) | calculée depuis `exercise_sessions.started_at`, `classroom_assignments.assigned_at` | `crm/school_usage_query.rb:43-62` | Retention (établissements) | Dérivée ; fenêtre « actif » de 14 jours |
| Présence | `sessions.last_seen_at, ip_address, user_agent` | `resolve_session.rb:29` | Retention (approx.) | Touchée toutes les 5 min : précision 5 min ; expire après 30 j d'inactivité |
| Tentatives de connexion | `login_attempts.succeeded, kind, created_at` | `authenticate.rb:51,67` | Activation (connexion) | Fiable ; contient l'IP |
| Ouverture de l'app installée | utilisée par `app_openers` (dashboard équipe, `team_dashboard_query.rb:156-164`) | non relevé | Retention | Source d'écriture non vérifiée |
| Abonnement push | `push_subscriptions.user_id, last_success_at, failure_count` | `register_push_subscription.rb:30,41-46` | Retention | Fiable ; purge des périmés |
| Envois push | `push_deliveries.motive, sent_at, status` | `deliver_push_notifications.rb:92` | Retention | Écrite à chaque tentative ; unicité (user, motive, object_key) ; pas de trace du clic ni de l'ouverture |
| Préférences / reports push | `push_preferences.turned_off_at, invitation_postponed_until` | `push_preferences_controller.rb` | Retention (désabonnements) | Conditionnelle |
| Devoir assigné | `classroom_assignments.assigned_at` | use case d'assignation | Activation (enseignant), Retention | Fiable |
| Journal d'audit | `audit_events.action, metadata, created_at` | ~60 use cases | Aucune directe | IP effacée par lot |
| Revenue | `Teams::Billing` (caisse), routes `teams.rb:144-154` | non détaillé | Revenue | Non relevé ici |

Non tracké (absent du code relevé) : pages vues hors 5 pages d'entrée, clics, durée d'une séance côté élève, ouverture d'un push, installation de la PWA, désinscription.

## 2. Écrans d'analyse existants

| Écran (route, rôle) | Tuile | Mesure | Requête |
|---|---|---|---|
| **Pilotage** `/teams/dashboard` (équipe ; filtres période 7/30/90 j/année, DRENA) | Inscrits | `users.created_at` dans la période | `TeamDashboardQuery#flows` (`team_dashboard_query.rb:136`) |
| | Élèves actifs | élèves distincts avec une séance démarrée | idem `:137` |
| | Exercices terminés | séances `completed` | idem `:136` |
| | Médailles par niveau | `exercise_badges.awarded_at` groupé par `level` | idem `:147-153` |
| | Assignations | `classroom_assignments.assigned_at` | idem `:139` |
| | Ouvertures de l'app, par rôle, dont Android | `app_openers` | idem `:156-164` |
| | Stocks : élèves, enseignants, classes actives, établissements actifs | comptes par rôle, couverture | `figures` `:78`, `:128`, `:172-180` |
| | Niveaux, DRENA, établissements, derniers inscrits, recherche de compte, usage push | blocs de détail | `levels :194`, `drena_rows :203`, `DrenaSchoolsQuery`, `recent_signups :218`, `AccountSearchQuery`, `PushUsageQuery` |
| **Croissance** `/teams/growth` (équipe ; 7/30/90 j ou dates) | Activité (signup, read, start, complete), par canal, contacts | événements reconstruits | `GrowthActivityQuery` (`:25,58,60,72`) |
| | Entonnoir élèves et rétention par semaine de cohorte | étapes lues en SQL | `StudentFunnelQuery` (`:41-62,99`) |
| | k enseignant : partages, inscriptions, par parrainage, conversion, cycle viral (médiane), élèves par enseignant | compteurs | `GrowthMetricsQuery`, `ViralCoefficient` |
| | Top parrains, classement des écoles, demandes d'adhésion en attente | classements | `GrowthMetricsQuery` |
| | k d'inscription élève par classe et école | `(qr + student_invite) / inscrits` | `SignupKFactorQuery` (`:15,31`) |
| **Accueil direction** `/school-admin/classrooms` (direction) | Classes, élèves, enseignants | trois chiffres | `DirectionHomeQuery#read` (`:33`) |
| | « À surveiller » | alertes (classe à faible activité) | `DirectionAlerts` |
| | Niveaux : « Faits seul (7 j) », taux de rendu | séances sans devoir | `level_bubbles`, `self_practice_by_level` (`:66-77`) |
| **Activité** `/school-admin/activity` (direction) | Fil : élève a rejoint, enseignant a donné un exercice | événements récents | `SchoolActivityQuery` |
| **Accueil enseignant** `/teachers` | « À suivre » : n élèves en retard sur n exercices | par classe | `TeacherHomeQuery` (`:42`) |
| **Classe** `/classrooms/:id` | Code, devoirs « x / 40 faits », liste filtrable par médaille | vue d'ensemble | `ClassroomOverviewQuery` (`:79`) |
| **Suivi d'un devoir** `/classrooms/:id/assignments/:id` | Faits, en retard, répartition par médaille, réussite par question, « prochain geste » | par devoir | `AssignmentFollowUps`, `ClassExerciseSuccessQuery` |
| **Fiche élève** `/classrooms/:id/students/:id` | Faits sur n, médailles, « fait seul 30 j » | par élève | `ClassroomStudents` |
| **Parrainage** `/teachers/invite` (enseignant) | Liens établissement et général, collègues inscrits grâce à vous | par enseignant | `identity/referrals` |
| CRM `Teams::Crm`, Caisse `Teams::Billing` | suivi des écoles, rapport pédagogie, signaux ; revenus | non relues tuile par tuile | `SchoolUsageQuery`, `FollowUpSignalsQuery`, `PedagogyReportQuery` |

`ClassAdoptionQuery#call` (`class_adoption_query.rb:109`) n'a aucun appelant dans `app/controllers` ni `app/views` : non branchée.

## 3. Simulation sur Develop (2026-12-02)

Playwright, Chromium, 390 px puis ordinateur. Délais mesurés depuis le conteneur de session.

| Parcours | Résultat | Délai |
|---|---|---|
| Accueil `/`, `/student` | s'ouvrent | 1,1 à 1,8 s |
| Connexion élève : numéro puis PIN (le pavé valide seul au 4e chiffre) | accueil élève `/students` | 2,4 s + 1,9 s |
| Accueil élève | carte de classe, 6 matières « exercice en retard », À faire (11 exercices) | 1,3 s |
| Exercice → « Faire l'exercice » → séance | séance créée (POST 303) | ~2,4 s |
| Séance rouverte | bouton devient « Reprendre ma copie » / « Recommencer » | — |
| « Vérifier ma copie » avec 5 questions sur 6 sans réponse | fenêtre « 5 questions sans réponse compteront fausses » ; après confirmation, résultat | 1,1 s |
| Résultat | **médaille Bronze, « À retravailler »**, alors que la correction affiche « Sans réponse » | — |
| Retour à l'accueil | ok | 1,3 s |
| Enseignant (`/teachers`) | 4 classes « à suivre » (ex. 40 élèves en retard sur 13 exercices) | login 4,7 s |
| Classe `/classrooms/:id` | liste des devoirs avec « n / 40 faits » | 1,2 s |
| Séance de l'élève vue côté enseignant, juste après | fiche élève : « Calculer des intégrales… Bronze, Rendu en retard le mer. 2 déc. » ; « 3 faits sur 13 » | immédiat |
| Suivi du devoir | « 11 / 40 faits, 29 en retard » ; répartition Bronze 7, Or 3, Diamant 1 ; réussite par question ; « prochain geste » | 1,2 s |
| `/teachers/invite` (parrainage) | écran ouvert, « Aucun collègue inscrit grâce à vous pour l'instant » | 1,1 s |
| Direction `/school-admin/classrooms` | 14 classes, 196 élèves, 6 enseignants ; « 1 classe avec peu d'activité : Tle D » ; **« Faits seul (7 j) : 0 » aux niveaux relevés (6ème à 1ère ; Tle tronqué)** | login 4,7 s |
| Direction, activité | liste des inscriptions et des devoirs donnés ; **la séance d'exercice n'apparaît pas** | 1,2 s |

Ce qui remonte : la séance et sa médaille, côté enseignant (fiche élève, suivi du devoir), sans délai visible.

Ce qui ne remonte pas ou reste à vérifier :
- La séance est un devoir assigné « rendu en retard » : elle compte donc dans « faits », pas dans « Faits seul (7 j) ». Le chiffre « Faits seul » à 0 est donc cohérent avec ce parcours ; il n'a pas été testé avec un exercice hors devoir.
- Le fil d'activité de la direction ne montre aucune séance d'exercice, seulement inscriptions et devoirs donnés.
- Une copie quasi vide reçoit Bronze : à confirmer si c'est la règle voulue (une médaille de participation) ou un défaut. Mon script n'a coché qu'une réponse sur six, ce n'est pas un parcours d'élève réel.
- La simulation a écrit une séance et un badge Bronze sur Develop (compte du jeu, élève de la Tle D).

Non joué :
- **Équipe, écrans `/teams/dashboard` et `/teams/growth`, avant/après** : bloqué. Les variables `LNCLASS_TEAM_CONTACT` et `LNCLASS_TEAM_PIN` sont absentes de l'environnement de la session, et la connexion équipe demande en plus le code à six chiffres. Les valeurs avant/après n'ont donc pas été relevées ; le code des requêtes est décrit au § 2.
- **Assignation par l'enseignant** : `/classrooms/:id/assignments/new` sans paramètres répond « Page introuvable » ; l'assignation se lance depuis une leçon de la classe. Non jouée, pour ne pas écrire un devoir de plus sur Develop.
- **Parrainage** : seul l'écran est ouvert ; aucun partage ni inscription par lien.
- **Push** : aucun abonnement possible en navigateur sans interface ; non testé.
- **Attribution des visites** : non rejouée (il faut une inscription élève par lien, donc une écriture et un nouvel élève).

## 4. Manques constatés

1. Pas d'événement stocké : tout est reconstruit à la lecture depuis des lignes métier ; ce qui n'est pas une ligne métier (visite hors 5 pages, clic, ouverture de push, installation) n'existe pas.
2. L'attribution visite → élève tient dans un cookie de 30 min ; une inscription faite plus tard perd sa source.
3. LastActivity et la médaille de séance sont dérivées : aucune valeur historique, un changement de règle de médaille recalcule le passé.
4. `ClassAdoptionQuery` existe sans écran.
5. Les écrans direction et enseignant mesurent le retard et la participation ; seuls les écrans équipe parlent d'acquisition et de viralité.
6. Le chiffre « Faits seul (7 j) » est à 0 sur les niveaux relevés (6ème à 1ère) de Develop pour la direction ; à relire avec un exercice hors devoir.
7. Revenue : aucune tuile relevée dans les écrans d'analyse équipe ; la caisse est un écran à part non relu ici.

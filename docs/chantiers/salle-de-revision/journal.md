# Journal — Salle de révision

## 2026-12-07 — Cadrage

Le PRD, l’ADR et l’UDR reprennent les décisions validées après lecture de Composa. Le rappel sans blocage est la règle de reprise en V1. Le plan décrit six lots et leurs preuves.

## 2026-12-07 — Lot 0

Le Référentiel de l’équipe configure le pilote. Le lien est visible directement sur les accueils élève et enseignant, et dans la navigation principale sur ordinateur. Le lien et l’accès direct lisent la même sélection de classes. Les contrats de source des sujets, de temps et de visibilité sont documentés dans le plan.

## 2026-12-07 — Lot A

Ma classe ouvre via les affectations actives du pilote. Un élève hors pilote peut rejoindre la salle privée visée par un lien ou code valide avec son compte. Un enseignant invité sans compte active son lien une seule fois. Les accès invités expirent ou sont révoqués depuis la salle. La durée de sept jours est retenue pour la V1.

## À trancher

- ~~Avant E, fixer la durée de conservation des rendus et les modalités associées.~~ Tranché par le porteur le 2026-12-08 : jusqu'à la fin de l'année scolaire (appliqué au lot E).
- **Réversible, option prudente appliquée** (bugfix Vrai/faux, 2026-12-09) · Le formulaire d'un sujet libre propose 11 formats, mais une question libre n'a ni propositions ni correction : seul « Vrai ou faux » se rend désormais en choix (Vrai, Faux, corrigé à la main). Choix unique, choix multiple, trous, ordonner, relier et sélection restent une réponse rédigée. À trancher : restreindre la liste du formulaire à « Vrai ou faux », « Rédigé » et « Sur le cahier », ou laisser l'enseignant écrire ses propositions dans « Propositions ou précisions ».
- **Réversible, option prudente appliquée** (lot résultats Wave, 2026-12-09) · Homonymes du classement : un numéro dès que « Prénom I. » se répète (« Bintou D. 1 », « Bintou D. 2 », dans l'ordre de l'identifiant public). Les revues sécurité et pannes silencieuses ont écarté l'allongement du nom (« Bintou Di. ») : il dévoilait jusqu'au nom entier entre élèves de plusieurs établissements. À trancher si le porteur préfère une lettre de plus.
- **Réversible, option prudente appliquée** (lot résultats Wave) · Les questions des résultats se replient dans une seule page (3 puis « Voir plus ») plutôt qu'une question par écran, qui demandait une route de plus. Les formulaires de notation de l'enseignant (une carte par copie) ne sont pas repliés : à reprendre si la page du correcteur reste trop longue.

## Retouches

- 2026-12-09 · #828 · Recette Develop (défauts 1 et 3) : formules rendues (contrôleur `math`) dans le sujet, la copie, le corrigé et les réponses de la Salle de révision ; aperçu de Ma classe échappé une seule fois (« c'est »). Restent ouverts, non triviaux sans reproduction : formule en ligne qui déborde à 390 px dans un exercice (défaut 5) et bande sous la modale plein écran (défaut 7). Une formule dans une liste déroulante (trous à choisir, association) reste en texte : un `<option>` ne peut pas porter KaTeX.

## 2026-12-07 — Lots B et C

Les séances et la Récré partagent les horaires serveur. Une séance programme un sujet créé par un membre ou les exercices publiés d’une feuille Prépare interro ou Prépare devoirs. La page de séance affiche ses consignes et les élèves s’y inscrivent à leur initiative. Elle conserve les références de source pour le figement au lot D. Le professeur invité peut programmer dans la seule salle associée à son invitation.

La Récré accepte une réponse à un message ou à un sujet et impose trois secondes entre les messages d’un même auteur dans une salle. Une composition active ferme les échanges jusqu’à la fin de la dernière séance en cours. Un professeur affecté peut annoncer, retirer une participation ou suspendre la prise de parole d’un élève pendant une heure. L’équipe traite les messages signalés depuis son accueil.

### À trancher

La V1 démarre avec cinq questions maximum pour un sujet créé dans la salle. Les formats Lnclass sont disponibles, avec un champ de précisions libre pour les propositions ou consignes. La durée de suspension de la Récré est fixée à une heure. Les sujets importés conservent tous les exercices sélectionnés et leurs formats.

## 2026-12-07 — Lot R (correctif)

Le signalement d’un message de la Récré passe par `UseCases::Classroom::ReportStudyRoomPost` et `Repositories::Classroom::StudyRoomReportRepository` : verrou sur le message, insertion idempotente adossée à l’index unique `study_reports_post_reporter`. Le contrôleur ne fait plus d’écriture ; les réponses HTTP et messages sont inchangés. Le test d’architecture sur `find_or_create_by` repasse.

## 2026-12-08 — Lot D

Le sujet est figé à la première lecture ou écriture à partir de `starts_at` (table `study_room_subjects` : questions à rendre d'un côté, correction de l'autre, jamais lue par une vue de composition). Chaque participant inscrit écrit sa copie (`study_room_copies`) par versions croissantes : une version égale ou plus ancienne ne remplace rien et répond sans erreur. L'état (fenêtre `starts_at <= heure < ends_at`, participation non retirée, clôture, version) est lu et l'écriture décidée sous le même verrou de séance, donc une écriture à `ends_at` est refusée même si la clôture n'a pas tourné. La clôture (`CloseStudyRoomSession`) est idempotente : elle fige les copies à l'échéance, quelle que soit l'heure d'exécution. Un job est planifié à l'échéance à la programmation de la séance, et toute lecture ou écriture d'une séance échue rattrape la clôture. Les accès sont revérifiés à chaque requête : un retrait de séance ou une révocation refuse l'écriture suivante.

Côté écran : l'attente affiche un compte à rebours calculé sur les secondes du serveur, la composition le temps restant, la progression et l'état d'enregistrement (« Réponse enregistrée », « Enregistré sur cet appareil. En attente de connexion. »). Le brouillon de l'appareil est renvoyé au retour du réseau. Une sortie d'écran de 2 s ou plus affiche « La séance continue. Il te reste [durée]. » sans rien bloquer. « Séance terminée » montre la version retenue de l'élève et signale ce qui est resté sur l'appareil. Aucun écran de comparaison ni de corrigé : lot E.

### À trancher

- **Réversible** · Un sujet créé dans la salle (questions libres) se compose en réponse rédigée, quel que soit le format choisi à la programmation ; le champ de précisions s'affiche au-dessus. Les propositions d'un format Lnclass ne sont structurées que pour les exercices de leçon (choix, trous, nombre, sélection, ordre, association, texte). Option prudente : aucune correction automatique ne peut exister pour un sujet libre.
- **Réversible** · Le figement d'un exercice de leçon reprend l'énoncé en texte, le titre, les points, l'unité et les propositions. Les blocs d'énoncé riches, figures et images de question ne sont pas repris. À traiter avant d'ouvrir des leçons qui en dépendent.
- **Réversible** · Pas de balayage récurrent des clôtures (`config/recurring.yml` n'est pas dans le lot) : le job planifié à la programmation et le rattrapage à la lecture suffisent, la fenêtre serveur refusant de toute façon toute écriture tardive. Si le porteur veut un balayage, ajouter une ligne `recurring.yml`.
- **Tranché par le porteur le 2026-12-08** · Durée de conservation des copies et des sujets figés : jusqu'à la fin de l'année scolaire. Le lot D conserve tout sans purge (clés étrangères `restrict`) ; la purge et la lecture des rendus arrivent avec le lot E.
- **Réversible** · La participation reste volontaire et réservée aux élèves inscrits ; un professeur affecté ou invité ne compose pas. Leur lecture du sujet et des copies relève du lot E.
- **Réversible** · Un membre absent de la séance n'accède pas encore au sujet figé : l'écran « Séance terminée » ne montre que la version retenue de l'élève inscrit. Le sujet et le corrigé des absents arrivent avec le lot E.
- **Réversible** · Sur un sujet à correction automatique, un participant voit le corrigé et les réponses des autres après la clôture et peut recalculer leurs points ; ni points ni verdicts des autres ne sont affichés (règle du porteur : réponses visibles après clôture).
- **Fichiers hors fiche touchés** · `config/routes/study_rooms.rb` (une route `copie` en lecture et en écriture), `app/controllers/classroom/study_room_sessions_controller.rb` et sa vue `show`, `test/architecture/use_case_policies_test.rb` (exemption de la clôture, job sans acteur), `test/controllers/concerns/secret_response_test.rb`, `test/infrastructure/orm/models_test.rb`. Locale ajoutée dans un nouveau fichier `study_room_composition.fr.yml`.

## 2026-12-08 — Revues du lot D

Corrections après revues : l'écran lit `stored` (une version ignorée par le serveur alors que le contenu diffère est renvoyée en N+1, jamais affichée « enregistrée ») ; un refus définitif 404/422 a son propre message et n'est pas renvoyé ; le job de clôture lit son Result (replanifié à l'échéance relue en base avant l'heure, séance absente journalisée sans donnée personnelle, autre échec levé) ; tout échec du figement refuse l'écriture ; tests de refus (autre classe, autre établissement, salle privée, invité, invitation révoquée), de concurrence à l'échéance (même verrou, vérifié par mutation) et assertions resserrées.

## 2026-12-08 — Lot E

Après la clôture (même seconde exacte `ends_at`, y compris quand le job n'a pas tourné : la lecture rattrape la clôture), l'écran « Après la séance » (`/seances/:id/resultats`) montre, par question, le corrigé puis la réponse de chaque participant. Règles du porteur appliquées : les réponses des autres sont visibles des participants non retirés et des correcteurs (professeur affecté à Ma classe, professeur invité de la salle) ; un membre absent voit le sujet et le corrigé, pas les copies ; un participant retiré de la séance ne voit rien. Entre élèves les noms sont « Prénom I. », les correcteurs voient le nom entier.

Corrigé automatique : toute séance tirée d'un cours (le sujet libre n'en a jamais, décision du lot D). Il est lu dans les corrections figées à la clôture (jamais avant) : bonne réponse en texte et explication. L'élève voit son verdict par question et ses points (« 3 sur 3 points », toute la question ou rien, les réponses rédigées n'entrent pas dans le total) ; les correcteurs voient le verdict de chacun ; un élève ne voit jamais le verdict d'un autre. Corrigé manuel (sujet libre) : l'organisateur (élève ou professeur) ou un correcteur le publie une seule fois, texte par question, visible de tous les membres de la salle. Note individuelle : un correcteur saisit une note sur 20 et/ou une appréciation par participant inscrit ; seul l'élève concerné la lit (la requête ne charge que la note du lecteur).

Conservation : copies, sujets figés, corrigés et notes sont supprimés pour les séances terminées avant le 1er septembre de l'année scolaire en cours (`Classroom::PurgeStudyRoomResultsJob`, ligne `purge_study_room_results` de `config/recurring.yml`, chaque nuit à 4 h 15). Avant même la purge, la lecture est refusée au-delà (l'écran de la séance dit que les rendus ne sont plus conservés) et la liste des séances terminées ne remonte plus les années révolues. Les séances elles-mêmes, leurs participations et la Récré restent. Pour Ma classe, l'accès disparaît de toute façon au changement d'année de la classe ; la règle pèse surtout sur les salles privées, permanentes.

Revues : la copie (et le nom) d'un participant retiré s'affichait chez les autres et chez le correcteur (formulaire de note en 404) : le dépôt n'en lit plus aucune, pour tous les lecteurs ; les assertions `assert_select "body", text:, count: 0` du lot réussissaient toujours (rails-dom-testing) et sont remplacées par `assert_not_includes response.body` ; une publication en conflit redirigeait sans message (alerte « Un corrigé était déjà publié… ») ; la correction automatique jugeait « faux » une question dont la correction manque ou est incomplète (clé absente, liste sans bonne réponse, valeur numérique vide, ordre vide) : verdict nil et question sortie du total, `else` de `correct?` remplacé par `when "match"` puis `ArgumentError`, `points` lu par `fetch` ; le job de purge lève s'il ne reçoit pas un succès ; tests ajoutés : professeur de l'école non affecté (refusé, la policy était déjà juste), invitation élève, membre privé absent, retiré noté, refus avant clôture, arguments de `load`, points exacts, verdict unique, corrigé manuel lu par un élève.

### À trancher

- ~~Le corrigé manuel est publié une seule fois et ne peut plus être modifié.~~ Tranché par le porteur le 2026-12-09 : non modifiable, confirmé.
- ~~La note individuelle est sur 20 ; barème à confirmer.~~ Tranché par le porteur le 2026-12-09 : note sur 20, points répartis sur l'ensemble des questions (lot F). Appréciation de 1 000 caractères au plus conservée.
- **Réversible** · Un participant retiré de la séance (modération) ne voit ni sujet, ni corrigé, ni copies. Le PRD dit seulement que les absents voient sujet et corrigé : le retiré est traité plus strictement par prudence.
- **Réversible** · Le correcteur est tout professeur affecté à la classe (Ma classe) ou invité de la salle (salle privée) ; il n'y a pas de désignation individuelle. Un élève organisateur publie le corrigé manuel mais ne lit pas les copies s'il n'a pas participé et ne note pas.
- **Réversible** · Correction automatique : une question juste rapporte tous ses points, sinon zéro (pas de points partiels). Les textes à trous se comparent sans majuscules, accents ni espaces superflus ; les nombres avec la marge de la question.
- **Fichiers hors fiche touchés** · `config/routes/study_rooms.rb` (trois routes), `config/recurring.yml` (purge nocturne), `app/controllers/classroom/study_room_sessions_controller.rb` et sa vue `show` (lien vers les résultats, filtre de conservation), `test/architecture/use_case_policies_test.rb` (exemption du job de purge), `test/controllers/concerns/secret_response_test.rb`, `test/infrastructure/orm/models_test.rb`, `db/schema.rb`. Locale ajoutée dans un nouveau fichier `study_room_results.fr.yml`.

## 2026-12-09 — Lot F (décisions du porteur)

Le porteur a tranché : annonce par un « + » dans le champ d'envoi (plus de carte repliée), corrigé publié non modifiable, note sur 20 répartie automatiquement entre les questions, classement visible de tous les membres non retirés. Il remplace la « note privée » du lot E. En tête de « Après la séance », l'élève lit sa copie corrigée (réponse, corrigé, points par question). L'enseignant ne tape plus aucune note : sujet automatique, la note est la somme des parts (20 réparties à parts égales) des questions justes, calculée à la lecture, les questions non corrigeables laissant leurs points aux autres ; sujet libre, il marque chaque réponse « Juste » ou « Fausse » et la note se calcule seule (`question_points` garde les points gagnés par question, `mark` la somme). La note saisie à la main du lot E et le décompte « x sur y points » d'après les points de chaque question disparaissent ; l'appréciation libre reste (une note saisie avant le lot F sur un sujet automatique n'est plus lue).

### À trancher

- **Réversible** · Sujet libre : l'enseignant marque juste/faux par question ; le porteur a écrit 5 questions → 5 points, appliqué 20/5 = 4 pour garder une note sur 20.
- **Réversible** · Classement chez un absent : seuls les participants non retirés et lui-même (à 0, ligne en évidence) y figurent, les autres absents n'y sont pas. Il ne voit toujours aucune copie.
- **Réversible** · Une question laissée « Non marquée » n'ajoute aucun point ; sans aucune question marquée, la copie reste « Non noté ». Option prudente : aucune question n'est comptée fausse d'office.
- **Réversible** · Un participant sans copie enregistrée ne figure pas au classement (le classement liste les copies). Égalités : même rang (1, 1, 3).
- **Réversible** · Le correcteur voit les noms entiers ; l'élève voit « Toi » sur sa ligne et « Prénom I. » pour les autres.
- **Réversible** · Pendant une composition en cours, l'enseignant qui peut annoncer garde un champ d'envoi en mode annonce permanent (les messages restent fermés), pour conserver la possibilité d'annoncer qu'offrait la carte supprimée.
- **Réversible** · Le barème n'est pas modifiable : chaque question reçoit le demi-point inférieur de 20/n, l'écart à 20 est réparti par demi-points, un par question en partant de la dernière (au centième au-delà de 40 questions). Valable pour tout nombre de questions, y compris un sujet tiré d'un cours ; toutes les parts sont positives et le total vaut 20.
- **Réversible** · Sans aucune marque soumise, seul le commentaire s'écrit : la note déjà donnée (marques ou note du lot E) reste. Sur un sujet tiré d'un cours, une note saisie au lot E est ignorée au profit de la note calculée.
- **Fichiers hors fiche touchés** · `db/schema.rb`, migration `add_question_points_to_study_room_grades`, locales `study_room_results.fr.yml` et `study_room_activity.fr.yml`, `test/controllers/classroom/study_room_activity_test.rb`, `test/domain/entities/classroom/study_room_grading_test.rb` (la méthode `score` par points de question est retirée).

## 2026-12-09 — Bugfix Vrai/faux d'un sujet libre

- Recette Develop, défaut 4 : une question « Vrai ou faux » d'un sujet libre arrivait en zone de texte. Cause : `StudyRoomSubjectBuilder` figeait toute question libre en `long_text`. Correctif : la question libre `true_false` est figée en `choice_one` avec les options Vrai et Faux (libellés `study_rooms.true_false_options`), sans correction (corrigé manuel). Les séances déjà figées gardent leur zone de texte.
- Test de régression rouge d'abord : `study_room_composition_test.rb`, « a true or false question of a free subject… ».

## 2026-12-09 — Lot résultats Wave (recette Develop, défauts 2 et 6)

- Résultats d'une séance (18 participants × 12 questions) : **20 983 px → 1 093 px** à 390 px. Ta note en tête, état du corrigé, classement 3 puis « Voir plus (n) » (ta ligne toujours visible), questions repliées 3 puis « Voir plus (n) » ; une question ouverte montre ta réponse et son verdict, le corrigé, puis les réponses des autres (3 puis « Voir plus »). La section « Ta copie corrigée » disparaît : ta réponse est dans chaque question (plus de doublon).
- Homonymes numérotés dans `ReadStudyRoomResults#short_names` (voir À trancher). « Voir plus » rend le focus au premier `summary` révélé (revue pannes silencieuses).
- Maquette avant/après envoyée au porteur avant le code ; captures 390 px et 1280 px envoyées.

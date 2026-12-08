# Journal — Salle de révision

## 2026-12-07 — Cadrage

Le PRD, l’ADR et l’UDR reprennent les décisions validées après lecture de Composa. Le rappel sans blocage est la règle de reprise en V1. Le plan décrit six lots et leurs preuves.

## 2026-12-07 — Lot 0

Le Référentiel de l’équipe configure le pilote. Le lien est visible directement sur les accueils élève et enseignant, et dans la navigation principale sur ordinateur. Le lien et l’accès direct lisent la même sélection de classes. Les contrats de source des sujets, de temps et de visibilité sont documentés dans le plan.

## 2026-12-07 — Lot A

Ma classe ouvre via les affectations actives du pilote. Un élève hors pilote peut rejoindre la salle privée visée par un lien ou code valide avec son compte. Un enseignant invité sans compte active son lien une seule fois. Les accès invités expirent ou sont révoqués depuis la salle. La durée de sept jours est retenue pour la V1.

## À trancher

- Avant E, fixer la durée de conservation des rendus et les modalités associées.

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
- **Fichiers hors fiche touchés** · `config/routes/study_rooms.rb` (une route `copie` en lecture et en écriture), `app/controllers/classroom/study_room_sessions_controller.rb` et sa vue `show`, `test/architecture/use_case_policies_test.rb` (exemption de la clôture, job sans acteur), `test/controllers/concerns/secret_response_test.rb`, `test/infrastructure/orm/models_test.rb`. Locale ajoutée dans un nouveau fichier `study_room_composition.fr.yml`.

## 2026-12-08 — Revues du lot D

Corrections après revues : l'écran lit `stored` (une version ignorée par le serveur alors que le contenu diffère est renvoyée en N+1, jamais affichée « enregistrée ») ; un refus définitif 404/422 a son propre message et n'est pas renvoyé ; le job de clôture lit son Result (replanifié à l'échéance relue en base avant l'heure, séance absente journalisée sans donnée personnelle, autre échec levé) ; tout échec du figement refuse l'écriture ; tests de refus (autre classe, autre établissement, salle privée, invité, invitation révoquée), de concurrence à l'échéance (même verrou, vérifié par mutation) et assertions resserrées.

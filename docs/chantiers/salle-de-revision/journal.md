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

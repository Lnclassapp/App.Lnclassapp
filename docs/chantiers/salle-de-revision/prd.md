# PRD — Salle de révision

**Lnclass · V1 · 7 décembre 2026**

## Objectif

Permettre à un élève de lancer une révision collective, de donner rendez-vous à ses camarades et de comparer leurs réponses après une composition chronométrée. Un professeur peut proposer le même parcours à sa classe ou intervenir dans une salle privée sur invitation.

## Périmètre

| Capacité | Règle V1 |
|---|---|
| Ma classe | Espace permanent accessible automatiquement aux élèves inscrits et aux professeurs affectés à cette classe de cet établissement. Le lien Salle de révision est visible directement sur leurs accueils, sur téléphone et ordinateur, et dans la navigation principale sur ordinateur. |
| Salles de révision privées | Chaque élève peut créer et nommer une salle permanente et inviter des élèves de tout Lnclass par lien ou code. Un lien individuel avec le rôle enseignant permet à un professeur à domicile d’y accéder sans compte Lnclass. |
| Sujets et séances | Tout membre autorisé peut ajouter un sujet et programmer une séance sans validation d’un professeur. La séance apparaît aussitôt dans la salle. La participation est volontaire. Les élèves et professeurs peuvent notamment ajouter à Ma classe les exercices de leçon issus de Prépare interro ou Prépare devoirs. Un organisateur peut aussi préparer son propre sujet. Les questions reprennent les formats pris en charge par Lnclass. |
| Annonces et Récré | Les professeurs affectés publient les annonces de Ma classe. Chaque organisateur publie les consignes de sa séance. La Récré permet aux membres d’écrire et de répondre aux messages ou aux sujets avant le début. L’écriture ferme à l’ouverture de la composition et reprend après. |
| Composition | Le sujet s’ouvre à l’heure prévue. Tous partagent la même heure de fin. L’élève peut revenir et reprendre sa copie pendant le temps restant. Une sortie d’écran admissible déclenche un rappel sans blocage. Un problème réseau est traité séparément. |
| Clôture et correction | À l’heure de fin, Lnclass fige automatiquement les dernières réponses reçues. Les participants voient les réponses de chacun, question par question. Si Lnclass peut corriger le sujet, le corrigé est disponible à la clôture. Sinon, l’organisateur publie le corrigé quand il est prêt. Les notes et appréciations individuelles restent visibles par l’élève concerné et le correcteur. |
| Modération | Dans Ma classe, les professeurs affectés peuvent supprimer des messages, retirer un élève d’une séance ou suspendre sa prise de parole. Dans une salle privée, le créateur et les admins peuvent supprimer des messages et retirer des membres. L’équipe Lnclass peut intervenir sur signalement. |

Le mode surveillé avec blocage après avertissements est prévu pour un chantier d’évaluation ultérieur. L’élection du chef de classe de Composa reste hors périmètre V1.

## Critères d’acceptation

```gherkin
Scénario: Planifier depuis une leçon
  Étant donné un élève membre de Ma classe
  Quand il ajoute un exercice Prépare interro ou Prépare devoirs et fixe un horaire
  Alors le sujet et la séance sont publiés sans approbation. Ses camarades choisissent de rejoindre.

Scénario: Rejoindre une salle privée
  Étant donné un élève inscrit ailleurs ou un professeur à domicile
  Quand il utilise une invitation valide
  Alors le premier rejoint la salle privée avec son compte élève. Le second entre avec le rôle enseignant invité sans compte Lnclass.

Scénario: Ouvrir la composition
  Étant donné une séance planifiée
  Quand l’heure de début arrive
  Alors le sujet devient accessible aux participants, le chronomètre se lance et l’écriture dans la Récré se ferme.

Scénario: Reprendre une copie
  Étant donné un élève qui compose
  Quand il quitte l’écran, puis revient avant la fin
  Alors sa copie reprend avec le temps restant. Une sortie admissible affiche un rappel sans blocage.

Scénario: Clôturer les rendus
  Étant donné des réponses reçues avant l’échéance, dont une copie encore ouverte
  Quand l’heure de fin arrive, même si l’organisateur est absent
  Alors les réponses sont figées et consultables entre participants. Une modification arrivée après l’échéance est refusée.

Scénario: Afficher la correction
  Étant donné un sujet à correction automatique ou manuelle
  Quand les rendus sont clôturés
  Alors le corrigé automatique est accessible. Le corrigé manuel apparaît dès publication, avec les notes individuelles réservées à leurs destinataires.
```

## Pilote

Activation via le ciblage administratif par classe ou niveau. Indicateur proposé pour le pilote · part des séances arrivées à échéance avec au moins deux rendus et un corrigé publié. Ventiler par type de salle et rôle de l’organisateur.

**Hypothèse de V1.** Les membres absents peuvent revoir le sujet et le corrigé. L’accès aux réponses des élèves est réservé aux participants encore autorisés et aux personnes habilitées à corriger la séance.

## Références

- [ADR](../../decisions/adr/0153-acces-salle-de-revision.md)
- [UDR](../../decisions/udr/0197-parcours-salle-de-revision.md)
- [Plan des lots](plan.md)

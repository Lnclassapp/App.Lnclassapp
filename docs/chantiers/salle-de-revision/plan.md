# Plan — Salle de révision

[PRD](prd.md) · [ADR](../../decisions/adr/0153-acces-salle-de-revision.md) · [UDR](../../decisions/udr/0197-parcours-salle-de-revision.md) · [État](etat.md)

## Dépendances

```mermaid
flowchart TD
  S["0 · Socle"] --> A["A · Salles et invitations"]
  A --> B["B · Sujets et programmation"]
  A --> C["C · Annonces et Récré"]
  B --> D["D · Composition et clôture"]
  C --> D
  D --> E["E · Réponses et corrigé"]
  E --> F["F · Décisions du 2026-12-09"]
```

| Lot | Surfaces et fichiers réservés | Dépend de | Test associé | Done quand |
|---|---|---|---|---|
| 0 · Socle et accès pilote | Routes `classroom.rb` et `teams.rb`, locales, accueils et navigation principale, contrats des salles et séances, configuration du pilote | Cadrage intégré | Ciblage par classe ou niveau, contrôle des accès directs, activation réservée aux admins | L’entrée est active pour les acteurs éligibles et les contrats communs sont documentés. |
| A · Salles et invitations | Parcours et persistance des salles, adhésions et invitations | 0 | Adhésion à Ma classe, invitation élève interétablissements, enseignant invité sans compte, expiration et révocation | Un élève ouvre Ma classe, crée une salle privée et y accueille un camarade et un enseignant invité. |
| B · Sujets et programmation | Ajout de sujet depuis la leçon, publication, programmation, page d’attente | A | Programmation par un élève, exercices Prépare interro et Prépare devoirs, sujet préparé par un membre, participation volontaire | La séance s’affiche aussitôt et un membre peut choisir d’y participer. |
| C · Annonces et Récré | Annonces, messages et réponses, modération et signalements | A | Annonce par un professeur affecté, limitation de débit, fermeture et reprise des échanges, droits de modération | La Récré est ouverte avant la composition, en lecture seule pendant celle-ci et rouverte ensuite. |
| D · Composition et clôture | Sujet figé, sauvegarde, minuterie, rappel et traitement de clôture | B et C | Arrivée tardive, changement d’écran, perte de réseau, concurrence à l’échéance, clôture répétée | Tous partagent l’heure de fin. La dernière réponse reçue avant l’échéance est figée même en l’absence de l’organisateur. |
| E · Réponses et corrigé | Comparaison par question, lecture des rendus, correction et publication | D | Visibilité avant et après échéance, profil absent, corrigés automatique et manuel, note individuelle privée | Les participants voient les réponses après clôture et consultent le corrigé une fois disponible. |
| R · Signalement par use case (correctif) | `UseCases::Classroom::ReportStudyRoomPost`, port et repository des signalements de la Récré, contrôleur des messages | C | Signalement créé, double signalement du même auteur sans doublon, message masqué refusé | L’écriture quitte le contrôleur ; mêmes réponses HTTP. |

## Lot F — Décisions du porteur du 2026-12-09

Dépend de E. Fichiers réservés : onglet Messages (`study_room_posts` : `index`, `_composer`, contrôleur des messages, Stimulus `classroom/composer_mode`), page « Après la séance » (use cases, policy, entités, dépôt et vue des résultats), colonne `question_points` de `study_room_grades`.

1. **Annonces dans le champ d'envoi.** La carte repliée « Publier une annonce » disparaît. Un « + » à gauche du champ, réservé à l'enseignant qui peut annoncer (`@access.announce?`), ouvre un petit menu « Annonce » ; le choisir met le champ en mode annonce (« Écrire une annonce », indication visible, annulation) et l'envoi poste `post_kind=announcement`. Sans JavaScript : menu `<details>` et lien `?mode=announcement`. Accessibilité : `aria-label`, `aria-expanded`, cible de 48 px, Échap ferme. Pas de « + » pour l'élève.
2. **Corrigé publié non modifiable** : confirmé, rien à changer. L'élève participant voit en tête de « Après la séance » sa copie corrigée : question, réponse, corrigé, points obtenus (automatique ou manuel).
3. **Barème** (corrigé par le porteur le 2026-12-09). L'enseignant ne saisit jamais de points. Les 20 points sont répartis automatiquement à parts égales entre les questions (demi-point, le reste sur la dernière). Sujet automatique : note = somme des parts des questions justes, questions non corrigeables exclues et leurs points redistribués. Sujet libre : l'enseignant marque chaque réponse « Juste » ou « Fausse » (un clic par question), la note sur 20 se calcule seule ; appréciation libre facultative ; la saisie d'une note à la main du lot E disparaît. Stockage : `study_room_grades.question_points` (jsonb, points gagnés par question) ; la note reste en `mark` (0..20).
4. **Classement visible de tous les membres non retirés.** Note sur 20 de chaque participant par ordre décroissant ; « Prénom I. » entre élèves, nom entier pour les correcteurs ; égalités au même rang ; sans note en bas (« Non noté »). Un absent le voit aussi, avec les participants et lui-même à 0 (ligne en évidence), sans les copies ; un retiré ne voit rien et n'y figure pas. Remplace la note privée du lot E.

Preuves : tests de use case et de contrôleur (classement, absent, retiré, non-membre ; points par question ; copie corrigée), test JS du menu, `bin/system-changed`.

## Contrats livrés par le socle

- **Accès pilote.** Le Référentiel de l’équipe active une classe ou un niveau. Les deux réglages sont indépendants et se cumulent. Une cible de niveau ouvre toutes les classes actives de ce niveau. Désactiver un niveau laisse ouvertes ses classes activées individuellement.
- **Espace de classe.** Utiliser le `public_id` de la classe comme identité de l’espace officiel. La requête `Queries::Classroom::StudyRoomPilotQuery` fournit uniquement les classes actives de l’année et d’un établissement actif. L’élève doit y avoir une adhésion en cours, le professeur une affectation dans son établissement courant. Le Lot A conserve cette frontière pour les salles de classe et ajoute la politique des salles privées.
- **Sujet.** Prépare interro et Prépare devoirs utilisent `Queries::Catalog::PrepareSheetsQuery` et les adaptateurs de lecture existants. Le Lot B associe un sujet à une salle et enregistre sa provenance. Le Lot D fige les questions et les références à la correction à l’ouverture. `PracticeGrading` sert aux entraînements du catalogue. Le cycle de copie notée s’appuie sur les contrats de `CloseExerciseSession` et `SyncOfflineCopy`. Le code de composition garde les réponses correctes hors du rendu avant la clôture.
- **Horloge et visibilité.** Le Lot B enregistre `starts_at` et `ends_at` avec `starts_at < ends_at`. Le Lot C lit ces bornes pour fermer l’écriture dans la Récré. Le Lot D utilise la même fenêtre `starts_at <= heure serveur < ends_at` pour accepter un rendu, y compris après une reconnexion. Le Lot E vérifie l’accès au rendu collectif après clôture. Les tests des lots D et E couvriront la seconde exacte de l’échéance et une exécution tardive du traitement de clôture.

## Vérification de collision

Le Lot 0 détient les routes, locales communes, navigation, contrats et horloge de séance. A détient les adhésions et invitations. B détient les sujets et l’attente. C détient les annonces, la Récré et la modération. D détient l’écriture des rendus et la clôture. E détient la lecture collective et la publication des corrigés. Le Lot 0 relève les fichiers réels, attribue chaque fichier partagé à un propriétaire et confirme que B et C peuvent s’exécuter en parallèle. Les écritures du schéma sont séquencées.

## Portes de sortie

- [ ] Contrats et chemins communs figés dans le Lot 0.
- [ ] Critères du PRD rejoués sur le jeu standard. Captures à 390 px et sur ordinateur pour les écrans.
- [ ] Tests ciblés par lot. `bin/system-changed` pour les écrans concernés. Preuve `bin/ci-quiet` sur le head final de chaque PR de livraison.
- [ ] Décisions numérotées et index générés avant fusion du cadrage.

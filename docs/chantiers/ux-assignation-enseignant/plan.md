# Plan — ux-assignation-enseignant

> Maquettes validées par le porteur le 2026-12-06 (elles font foi ; données fictives). Règles : skill `ecrans-wave` (mêmes règles que l'élève), composants `app/views/shared/screens/`.

## Graphe

```
Lot A Liste des feuilles (leçon, vue enseignant)   ┐  une seule PR, une seule branche
Lot B Assignation et jours de séance               ┘  feature/ux-enseignant-assignation
```

**Décision du porteur (2026-12-06)** : les lots A et B sont réunis en **une seule PR**, confiée à un pilote. Un commit par lot (A puis B) sur la même branche. Les branches `feature/ux-enseignant-feuilles` ne sont pas utilisées.

## Lot A — Liste « Prépare interros / devoirs » de l'enseignant

- **Type**         : feature · branche `feature/ux-enseignant-assignation` (commune avec le lot B)
- **Maquette**     : [`maquettes/lecon.html`](maquettes/lecon.html) (la version élève : `../simplification-ecrans-eleve/maquettes/lecon.html`)
- **Couche**       : ui + lecture (query) pour la valeur « N/M assignés ». Aucune route, aucune migration.
- **Écrans**       : la leçon dans une classe (`/classrooms/:id/courses/:slug`, `classroom/classroom_courses#show`) et hors classe (`/courses/:slug`, `catalog/courses#show`, vue enseignant).
- **Fichiers**     : `app/views/catalog/courses/_prepare_sheets.html.erb`, `_teacher_header.html.erb`, `show.html.erb`, `app/views/classroom/classroom_courses/show.html.erb`, `_notion_gaps.html.erb`, la query qui lit les feuilles, `config/locales/catalog/courses.fr.yml`, les tests associés
- **Ce qui change** :
  1. Écran intérieur : flèche retour + grand titre (nom de la leçon), sous-titre « Leçon N · <matière> · <classe ou niveau> ». **« progression DPFC 2026-2027 » retiré.**
  2. « Réviser » : une ligne « Fiche de révision » (ouvre la fiche, comme l'élève).
  3. « Dans votre classe » (dans une classe seulement) : une ligne « N élèves à revoir » + détail (deux premiers noms « et N autres » · « N lacune(s) levée(s) »), qui ouvre le détail actuel. Section masquée si personne.
  4. « Prépare interros » et « Prépare devoirs » : listes plates dans une carte blanche, icône pastel, titre « Interro N · <notion> » / « Sujet N · <titre> », détail « N exercices » (et « niveau N » pour un sujet), **valeur à droite = exercices de la feuille assignés à cette classe, « N/M » + « assigné(s) »**, rien si aucun ; hors classe, pas de valeur. 3 lignes puis « Voir plus (n) ». Section masquée si vide.
  5. Plus de grandes cartes encadrées en police « papier » dans la liste (la feuille elle-même garde son papier).
- **Test associé** : sous-titre sans « DPFC » ; « Voir plus (n) » ; « N/M assignés » juste pour la classe (pas les autres classes) ; pas de valeur hors classe ; « Dans votre classe » masquée sans élève à revoir ; tests système touchés relancés
- **Done quand**   : la leçon du compte enseignant de recette rend la maquette à 390 px et 1440 px, clair et sombre ; captures envoyées ; PR prête avec la ligne de preuve `bin/ci-quiet`

## Lot B — Assignation et jours de séance

- **Type**         : feature + bugfix · branche `feature/ux-enseignant-assignation`
- **Maquettes**    : [`maquettes/assigner-1-choisir.html`](maquettes/assigner-1-choisir.html), [`assigner-2-panneau.html`](maquettes/assigner-2-panneau.html), [`assigner-3-jours.html`](maquettes/assigner-3-jours.html), [`assigner-4-fait.html`](maquettes/assigner-4-fait.html), [`jours-de-seance.html`](maquettes/jours-de-seance.html)
- **Couche**       : ui (feuille, bandeau, panneau) + contrôleurs `classroom/assignment_batches`, `classroom/assignments`, `classroom/session_days` ; use case d'envoi par lot si l'envoi doit accepter les jours de séance dans la même requête. **Aucune route nouvelle**, aucune migration. **Aucun droit élargi** : l'envoi reste à l'enseignant de la classe (policies actuelles).
- **Fichiers**     : `app/views/catalog/courses/sheets/_teacher_bar.html.erb`, `_batch_bar.html.erb`, `app/views/classroom/assignments/_toggle.html.erb`, `new.html.erb`, `create.turbo_stream.erb`, `app/views/classroom/assignment_batches/create.turbo_stream.erb`, `app/views/classroom/session_days/edit.html.erb`, le contrôleur Stimulus `assignment-batch`, les contrôleurs ci-dessus, `config/locales/classroom/*.fr.yml`, les tests associés
- **Ce qui change** :
  1. **Un seul chemin** : sous chaque exercice, une seule bascule « Choisir » / « Choisi » (plus de bouton « Assigner à <classe> » par exercice). La ligne garde « Pas encore fait par la classe » à gauche.
  2. **Bandeau du bas** : « N exercice(s) choisi(s) » + « Vider » + bouton plein « Assigner à <classe> ».
  3. **Panneau « Assigner à <classe> »** (panneau du bas sur téléphone, fenêtre centrée sur ordinateur) : « Les élèves le reçoivent tout de suite dans leur classe. », les exercices choisis (liste plate), « À rendre » = **la date calculée (prochaine séance), affichée avant l'envoi** avec « Votre prochaine séance · <jours> » et « Changer » (ouvre les jours de séance), bouton « Assigner N exercices ».
  4. **Classe sans jours de séance** : le même panneau montre « Quels jours voyez-vous la <classe> ? » (6 jours) ; la date apparaît dès qu'un jour est choisi ; l'envoi enregistre les jours puis assigne. **Plus jamais « Action refusée »** pour ce cas.
  5. **Après l'envoi** : message « C'est fait — N exercices assignés à la <classe>, à rendre <date> » ; sous chaque exercice assigné « ✓ Assigné · pour <date> · N/M faits » et « Retirer » en lien.
  6. **Bug** : le premier « Assigner » rendu en pavé noir sans texte lisible disparaît avec le point 1 ; vérifier qu'aucun bouton plein n'a de texte de même couleur que son fond.
  7. **Jours de séance** (menu ⋮ de la classe) : même panneau, « Un devoir est à rendre à votre prochaine séance. », 6 jours, ligne « Prochaine séance » avec la date à droite et « Les dates déjà données ne changent pas », « Enregistrer ».
  8. **Date de rendu** : **inchangée** (prochaine séance), décision du porteur du 2026-12-06 ; aucune date libre.
  9. L'équipe garde sa bascule unitaire actuelle (revue) ; la direction ne voit toujours ni « Choisir » ni bandeau.
- **Test associé** : un seul contrôle par exercice ; envoi par lot sans jours de séance → panneau des jours puis assignation (plus de refus) ; date affichée avant envoi = date enregistrée ; « Retirer » ; refus inchangés (direction, autre établissement, élève) ; test système du parcours complet à 390 px
- **Done quand**   : le parcours du compte enseignant de recette rend les 5 maquettes à 390 px et 1440 px, clair et sombre ; captures envoyées ; PR prête avec la ligne de preuve `bin/ci-quiet` ; revues `security-reviewer` et `silent-failure-hunter` (contrôleurs et use case touchés)

---

## Vague 2 — L'exercice en carte, assigné en un appui (demande du porteur, 2026-12-09)

> Maquette validée par le porteur le 2026-12-09 : [`maquettes/exercice-carte.html`](maquettes/exercice-carte.html). Inspiration : une publication de réseau social (en-tête, aperçu, « Voir plus », barre d'actions) ; flèche « Assigner » de type vote, médailles comme statistique. Icônes **dessinées pour Lnclass** (aucun asset d'un autre produit).

```
Lot C La carte de l'exercice (aperçu, Voir plus, médailles)  →  Lot D Assigner en un appui (Annuler, choix de la classe)
```
Une seule branche, une seule PR, un commit par lot, C puis D (mêmes fichiers de vue).

### Lot C — La carte de l'exercice, vue enseignant

- **Type**         : feature · **Couche** : ui + lecture (query). Aucune route, aucune migration, aucun droit changé.
- **Écran**        : la feuille d'une leçon, vue enseignant (`…/courses/:slug/feuilles/:sheet`, dans une classe et hors classe). L'élève, le visiteur et l'équipe ne changent pas.
- **Ce qui change** :
  1. Chaque exercice est une carte blanche (rayon 20 px) : en-tête (pastille du numéro, « Exercice N », « N points · N questions »), aperçu de l'énoncé et des premières questions **replié à environ 120 px** avec un fondu, lien « Voir plus » / « Voir moins » (Stimulus, sans requête ; le contenu complet est déjà dans la page), étiquettes des formats de questions (QCM, Vrai ou faux, Relier…) quand elles existent.
  2. Barre d'actions en pied de carte (séparée par un filet) : à gauche la commande d'assignation (lot D ; au lot C, la commande actuelle déplacée dans la barre), à droite la statistique.
  3. **Statistique** : exercice assigné à la classe → médailles **Or, Argent, Bronze** (icône médaille dessinée, nombre d'élèves présents par médaille, lues par `Queries::Assessment::Medals.by_assignment`), le tout lien vers le suivi du devoir ; « N/M faits » en étiquette. Non assigné → « N/M faits » s'il y en a (`ClassExerciseSuccessQuery`), sinon « Pas encore fait ». Hors classe : pas de statistique. Une médaille à 0 n'est pas affichée.
  4. Le sujet complet au format « épreuve » (UDR sujet-comme-une-épreuve) reste accessible à l'impression (`@media print`) — voir « À trancher ».
- **Test associé** : carte rendue pour l'enseignant seulement ; « Voir plus » présent ; médailles justes pour la classe (pas d'une autre classe, pas d'élève parti) ; « Pas encore fait » ; aucune statistique hors classe ; élève et équipe inchangés.
- **Done quand**   : maquette rendue à 390 px et 1440 px, clair et sombre, captures envoyées.

### Lot D — Assigner en un appui

- **Type**         : feature · **Couche** : ui + contrôleur `classroom/assignments` (création et retrait existants). **Aucune route nouvelle**, aucune migration, policies inchangées.
- **Ce qui change** :
  1. Dans une classe : bouton pilule « ▲ Assigner » avec, dessous, « pour <date de la prochaine séance> » **calculée et affichée avant l'appui** (décision du 2026-12-06 conservée). Un appui crée l'assignation (POST actuel), sans confirmation.
  2. Après l'appui : la pilule devient pleine « ▲ Assigné · pour <date> » avec ✕ (retrait actuel), et un bandeau « Assigné à la <classe> · pour <date> — Annuler » reste 5 s ; « Annuler » retire l'assignation qui vient d'être créée.
  3. Classe sans jours de séance : le premier appui ouvre le panneau des jours (lot B), puis assigne.
  4. Hors classe (page d'un cours, plusieurs classes du niveau) : le premier appui ouvre la liste des classes ; un appui sur une classe assigne. Une seule classe : un appui.
  5. Le choix multiple (« Choisir » + bandeau « Assigner à <classe> ») est retiré de la feuille de l'enseignant : le geste unitaire le remplace — voir « À trancher ».
- **Test associé** : un appui → assignation à la date affichée ; « Annuler » → retirée ; sans jours de séance → panneau puis assignation ; hors classe → choix de la classe ; refus inchangés (direction, autre établissement, élève) ; test système du parcours à 390 px.
- **Done quand**   : captures 390 px et 1440 px envoyées ; revues `security-reviewer` et `silent-failure-hunter` (contrôleur touché) ; PR prête avec la ligne de preuve `bin/ci-quiet`.

---

## Vague 3 — La carte pour l'élève et l'équipe (demande du porteur, 2026-12-09)

> Maquette validée par le porteur le 2026-12-09 : [`maquettes/exercice-carte-eleve-equipe.html`](maquettes/exercice-carte-eleve-equipe.html). Même carte que l'enseignant (vague 2) : en-tête, aperçu replié, « Voir plus », étiquettes, barre en pied de carte.

```
Lot E La carte de l'élève  →  Lot F La carte de l'équipe
```
Une seule branche, une seule PR, un commit par lot (mêmes vues : `_paper`, `prepare_sheets/show`).

### Lot E — La carte de l'élève

- **Type** : feature · **Couche** : ui + lecture (la médaille et la note de l'élève sur chaque exercice). Aucune route, aucune migration, aucun droit changé.
- **Écran** : la page de lecture d'une feuille côté élève (`/courses/:slug/feuilles/:sheet`, `catalog/prepare_sheets#show`, mode :student lu en :reading). La feuille à remplir (`fill`) ne change pas. Le visiteur garde l'épreuve.
- **Ce qui change** :
  1. Chaque exercice en carte (comme l'enseignant), aperçu replié, « Voir plus ».
  2. Barre : à gauche « ▶ Commencer » (bouton plein) qui ouvre la feuille à remplir **directement à cet exercice** (ancre du frame de l'exercice ; décision du porteur) ; exercice déjà fait : « Voir ma correction » (la page de résultat de sa meilleure copie). À droite : fait → **sa médaille (Or/Argent/Bronze) et sa note sur 20** ; à faire → « Pas encore fait » ; devoir de sa classe pas encore rendu → étiquette « À rendre <date> » et « Devoir de la classe ».
  3. Le bouton unique « Commencer l'exercice » du bas de page disparaît (chaque carte a le sien).
  4. Impression : l'épreuve, comme pour l'enseignant.
- **Test associé** : carte et « Commencer » vers l'ancre de l'exercice ; médaille et note de l'élève lui-même (jamais d'un autre élève) ; « Voir ma correction » vers sa copie ; « À rendre » pour un devoir non rendu ; visiteur et enseignant inchangés.

### Lot F — La carte de l'équipe

- **Type** : feature · **Couche** : ui + lecture (un compte). Aucune route, aucune migration, aucun droit changé.
- **Ce qui change** :
  1. Chaque exercice en carte, statut éditorial (« Publié » / « Brouillon ») en pastille dans l'en-tête.
  2. Barre : à gauche la commande d'assignation actuelle de l'équipe (inchangée) ; brouillon : « Brouillon : pas encore assignable » ; à droite **« N élèves l'ont fait »** (élèves distincts ayant une copie terminée, tous établissements ; un seul nombre, ni nom ni classe ; décision du porteur).
- **Test associé** : carte et statut pour l'équipe ; le nombre d'élèves juste (distincts, copies terminées) ; direction inchangée.
- **Done quand (E et F)** : captures 390 px et 1440 px, clair et sombre ; revues `security-reviewer` et `silent-failure-hunter` (lecture de données d'élève) ; PR prête avec la ligne de preuve `bin/ci-quiet`.

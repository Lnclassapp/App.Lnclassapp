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

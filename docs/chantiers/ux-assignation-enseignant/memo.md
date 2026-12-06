# Memo — ux-assignation-enseignant

> Chantier ouvert par l'orchestrateur le 2026-12-06, à la demande du porteur. Suite de [`ux-compte-enseignant`](../ux-compte-enseignant/memo.md) : mêmes règles « style Wave » que l'élève (skill `ecrans-wave`), maquette validée écran par écran avant tout lot.

## Demande du porteur (2026-12-06)

1. Le design de la liste des exercices « Prépare interros » et « Prépare devoirs » (page d'une leçon, vue enseignant).
2. Puis l'UX/UI de l'assignation et de la définition des jours de séance de l'enseignant.

## Audit en captures (2026-12-06, jeu standard local, compte enseignant de recette, 390 px)

### Liste « Prépare interros / devoirs » (`/classrooms/:id/courses/:slug`, `/courses/:slug`)
- 9 grandes cartes encadrées en police « papier » (« PRÉPARE INTERROS N°1 »), l'une sous l'autre : environ 1 500 px à 390 px, sans « Voir plus ».
- Rien ne dit, dans une classe, ce qui est déjà assigné.
- L'élève a déjà sa version Wave (maquette `simplification-ecrans-eleve/maquettes/lecon.html`) : l'enseignant ne l'a pas.
- En tête : « Leçon 1 — progression DPFC 2026-2027 » (retiré ailleurs au lot D de `ux-compte-enseignant`).

### Assignation (feuille `…/feuilles/:sheet`)
- Deux chemins pour la même chose sous chaque exercice : « Choisir » (devoir composé, bandeau « Envoyer à <classe> ») **et** « Assigner à <classe> ».
- Les boutons sont en bas de chaque exercice, dans une page de 3 000 à 4 000 px : on assigne sans voir la liste.
- Le premier « Assigner » est un pavé noir **sans texte lisible** (bouton plein, texte noir).
- Sans jours de séance, « Envoyer à 5ème » répond **« Action refusée — Indiquez d'abord vos jours de séance : assignez un exercice à cette classe, la question vous sera posée »** : impasse, il faut repasser par un autre bouton.
- « Assigner » ouvre bien le panneau « Quels jours voyez-vous la 5ème ? » puis « C'est fait — à rendre mercredi 9 déc. » ; la date n'est jamais choisie ni montrée avant l'envoi.
- Une fois assigné : « Assigné à 5ème · Pour mer. 9 déc. » + « Retirer », en boutons encadrés.

### Jours de séance (`/classrooms/:id/session_days/edit`)
- Panneau du bas correct (6 jours, « Prochaine séance : jeudi 10 déc. », « Les dates déjà données ne changent pas »), mais il n'existe que dans le menu ⋮ de la classe ou au premier « Assigner ».

## Ordre

1. Maquette de la liste (leçon, vue enseignant) → validation.
2. Maquette du parcours d'assignation (choisir, date, jours de séance, confirmation) → validation.
3. Plan des lots, puis lots.

## Hors périmètre
- Le contenu des feuilles (énoncés, barème), la vue de l'élève, le suivi d'un devoir (fait au chantier précédent).

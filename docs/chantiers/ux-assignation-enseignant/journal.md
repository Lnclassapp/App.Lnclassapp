# Journal — ux-assignation-enseignant

## Validations d'écrans

| Date | Écran | Variante retenue | UDR |
|---|---|---|---|
| 2026-12-06 | Leçon, liste des feuilles (enseignant) | `maquettes/lecon.html` (Réviser, Dans votre classe, Prépare interros / devoirs en listes plates, « N/M assignés » à droite, sans « progression DPFC ») | à poser au lot A |
| 2026-12-06 | Assignation et jours de séance | `maquettes/assigner-1` à `-4` + `jours-de-seance.html` (un seul « Choisir », panneau avec la date avant l'envoi, jours de séance dans le panneau, plus de « Action refusée ») | à poser au lot B |

## À trancher
- 2026-12-09 · Le sujet « épreuve » de l'enseignant (UDR sujet-comme-une-epreuve) devient des cartes à l'écran ; option prudente appliquée : il reste au format épreuve à l'impression. À confirmer.
- 2026-12-09 · Le choix multiple (« Choisir » + bandeau) disparaît de la feuille de l'enseignant au profit d'« Assigner » en un appui ; option prudente : le code du lot par lot reste (route, use case), seule la vue le quitte. À confirmer.
- 2026-12-09 · Lot C : la carte ne concerne que l'enseignant (`current_actor.teacher?`) ; la direction et l'équipe gardent l'épreuve et la ligne « n / N élèves ont réussi ». Réversible.
- 2026-12-09 · Lot C : le Diamant (sans-faute) est compté avec l'Or, la carte n'affichant que trois paliers. Réversible.
- 2026-12-09 · Lot C : « environ N min » de la maquette absent (aucune donnée de durée) ; étiquettes de formats limitées à QCM, Vrai ou faux, Texte à trous, Calcul. Réversible.
- 2026-12-09 · Lot C : dans la carte, la commande d'assignation actuelle est rendue sans sa ligne « n/N faits » (la statistique de la barre la remplace) ; le lot D remplacera la commande.
- 2026-12-09 · Lot D : « Annuler » réutilise le retrait existant (`archive`) : l'assignation est archivée, et la notification aux élèves partie à la création n'est pas rappelée. Option prudente, réversible ; à confirmer (délai avant l'envoi de la notification ?).
- 2026-12-09 · Lot D : la date « pour <date> » sous le bouton est calculée à l'affichage de la page ; si elle change avant l'appui (minuit, jours de séance modifiés ailleurs), l'assignation prend la date du moment de l'appui, comme avant. Pas de garde `expected_due_on` sur la création unitaire. Réversible.
- 2026-12-09 · Lot D : le code serveur par lot est gardé (route, use case, flux Turbo) ; les vues `_batch_bar` et `_batch_panel` et le contrôleur Stimulus `assignment-batch` restent dans le dépôt, sans appelant. Le test système du parcours par lot est supprimé, ses tests de contrôleur restent. À trancher : les retirer.
- 2026-12-09 · Lot D : plusieurs classes hors classe : une pilule « Assigné à <classe> » par classe assignée, et une liste « Assigner » pour les autres (liste ouverte au premier appui). Dans la liste, une classe sans jours ouvre le panneau des jours. Réversible.

## 2026-12-06 — Ouverture
- Audit en captures (voir memo). Maquette de la liste : `maquettes/lecon.html` (en attente de validation).
- 2026-12-06 · Date de rendu : reste la prochaine séance, affichée avant l'envoi ; pas de date libre — décision du porteur (recommandation acceptée).
- 2026-12-06 · Lots A et B réunis en une seule PR, ouverte pour être reprise par un pilote (branche `feature/ux-enseignant-assignation`) — décision du porteur. Les deux sessions lancées ont été arrêtées sans rien pousser.

## 2026-12-06 — Reprise des lots A et B
- À remplir par le pilote : un commit par lot, captures envoyées (jamais commitées), ligne de preuve `bin/ci-quiet`, revues `security-reviewer` et `silent-failure-hunter` (lot B).

## 2026-12-09 — Vague 2 : l'exercice en carte
- Demande du porteur : assigner d'un clic depuis la barre de l'exercice, aperçu avec « Voir plus », icône « Assigner » de type vote, médailles comme statistique (inspiration : publication Facebook ou Quora).
- Captures de l'actuel (feuille de Tle D, 390 px) : sujet « épreuve » de 3 300 px, « Assigné » en bas de chaque exercice.
- Maquette `maquettes/exercice-carte.html` validée par le porteur. Décisions du porteur : un appui assigne tout de suite, bandeau « Annuler » 5 s ; hors classe, le premier appui fait choisir la classe.
- Plan : lots C et D (plan.md, vague 2).
- Lot C livré : requête `ClassExerciseMedalsQuery`, partiel `_card_stat`, contrôleur Stimulus `catalog--exercise-card`, icône `medal` (vendor/lnclass-icons/24/solid). Captures envoyées, jamais commitées.
- Lot D livré : pilule « Assigner » en un appui (`_card_assign`, `_card_pick`), toast « Annuler » (action existante des toasts, 5 s), icône `assign-up` (contour et pleine) ; « Choisir » et le bandeau quittent la feuille de l'enseignant. Captures envoyées, jamais commitées.

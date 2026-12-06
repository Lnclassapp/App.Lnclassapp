# Journal — ux-assignation-enseignant

## Validations d'écrans

| Date | Écran | Variante retenue | UDR |
|---|---|---|---|
| 2026-12-06 | Leçon, liste des feuilles (enseignant) | `maquettes/lecon.html` (Réviser, Dans votre classe, Prépare interros / devoirs en listes plates, « N/M assignés » à droite, sans « progression DPFC ») | à poser au lot A |
| 2026-12-06 | Assignation et jours de séance | `maquettes/assigner-1` à `-4` + `jours-de-seance.html` (un seul « Choisir », panneau avec la date avant l'envoi, jours de séance dans le panneau, plus de « Action refusée ») | à poser au lot B |

## À trancher

## 2026-12-06 — Ouverture
- Audit en captures (voir memo). Maquette de la liste : `maquettes/lecon.html` (en attente de validation).
- 2026-12-06 · Date de rendu : reste la prochaine séance, affichée avant l'envoi ; pas de date libre — décision du porteur (recommandation acceptée).
- 2026-12-06 · Lots A et B réunis en une seule PR, ouverte pour être reprise par un pilote (branche `feature/ux-enseignant-assignation`) — décision du porteur. Les deux sessions lancées ont été arrêtées sans rien pousser.

## 2026-12-06 — Reprise des lots A et B
- À remplir par le pilote : un commit par lot, captures envoyées (jamais commitées), ligne de preuve `bin/ci-quiet`, revues `security-reviewer` et `silent-failure-hunter` (lot B).

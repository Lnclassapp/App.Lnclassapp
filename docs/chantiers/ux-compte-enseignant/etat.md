# État — ux-compte-enseignant

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-05 · **Vague** : 1 · **Où on en est** : lots A, B, C intégrés dans Develop ; lot D en cours ; lot E ouvert en PR, à reprendre ; lot F (droits) à lancer.

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| A Accueil enseignant | executant · session_01Q2c4dmfodoeGCKp1PLJ1tq | `feature/ux-enseignant-accueil` | #774 | 3750617 | intégré (2026-12-05) |
| B Écran Classe | executant · session_01Q2c4dnbxyjFMBpAzFFfMdK | `feature/ux-enseignant-classe` | #775 | b748b5e3 → 5c7c67df | intégré (2026-12-05) |
| C Suivi d'un devoir + remédiation | executant · session_01Q2c4dqrrkg2YbmMCLyGV3i | `feature/ux-enseignant-suivi-devoir` | #776 | 2753f901 | intégré (2026-12-05, UDR-0194) |
| C' Correctif tests du suivi | executant · session_01Q2c4dpgeJytuQiYUZY2hfz | `fix/ux-enseignant-suivi-tests` | #779 | 837c84a9 → 8071701d | intégré (2026-12-05) |
| D Liste des cours | executant · session_01Q2c4dpAEEE7TXXXBYQRdke | `feature/ux-enseignant-cours` | à venir | — | en cours (maquettes validées 2026-12-05) |
| E Retouches + code mort | à reprendre (s'assigner avant de pousser) | `feature/ux-enseignant-retouches` | #777 | — | plan et maquettes validés, code à écrire |
| F Accès au suivi d'un devoir (droits) | — | — | — | — | à lancer après B et C (décision du porteur 2026-12-05) |

## Livraison

| Jalon | Date et heure | SHA ou lien | Verdict |
|---|---|---|---|
| Preuve PR | | | |
| Recette Staging | | | |
| Vérification production | | | |

## Décisions

Prises :

- 2026-12-05 · Périmètre = tout le parcours enseignant ; audit en captures d'abord — par le porteur.
- 2026-12-05 · Maquettes validées écran par écran avant tout lot, aucun code applicatif avant — par le porteur.

- 2026-12-05 · Écran Classe : seulement les devoirs des matières de l'enseignant — par le porteur.
- 2026-12-05 · Écrans enseignant soumis aux règles « style Wave » de l'élève — par le porteur.
- 2026-12-05 · Accueil : maquette v4 validée, croix des annonces gardée (amende UDR-0077 §3.1) — par le porteur.
- 2026-12-05 · Suivi d'un devoir validé ; remédiation en classe tirée de la banque de la fiche, sans bouton — par le porteur.
- 2026-12-05 · Ordre 1 → 5 ; retouches fondues dans le lot de leur écran — par le porteur.
- 2026-12-05 · Lot C : « Reprend les questions … », pas de durée inventée, un piège par fiche, `?filter=` — par le porteur.
- 2026-12-05 · Lot B : 8 points tranchés (2–6 acceptés, 7 et 8 corrigés, 1 → lot F) — par le porteur.
- 2026-12-05 · Liste des cours : tuiles par niveau comme l'élève, un niveau = ses leçons dans la matière de l'enseignant, anciennes icônes, sans « Progression DPFC » — par le porteur.
- 2026-12-05 · Lot E : 4 écrans validés ; fiche élève limitée aux devoirs des matières de l'enseignant ; lot confié à un autre pilote via #777 — par le porteur.

Ouvertes : `## À trancher` de [`journal.md`](journal.md).

## Relais

- Lot, PR et SHA vérifié · B #775 (5c7c67df) et C' #779 (8071701d) intégrés ; D en cours (session_01Q2c4dpAEEE7TXXXBYQRdke) ; E #777 à reprendre
- Preuve et lien · `bin/ci-quiet` niveau pr vert sur b748b5e3 (#775) et 837c84a9 (#779)
- Prochaine action et responsable · orchestrateur : recevoir la PR du lot D, la vérifier et la fusionner ; lancer le lot F ; suivre #777
- Blocage éventuel · aucun

# État — ux-compte-enseignant

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-07 · **Vague** : 1 (retouches G, H) · **Où on en est** : lots A à H intégrés dans Develop ; chantier terminé, reste les points « À trancher » du journal.

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| A Accueil enseignant | executant · session_01Q2c4dmfodoeGCKp1PLJ1tq | `feature/ux-enseignant-accueil` | #774 | 3750617 | intégré (2026-12-05) |
| B Écran Classe | executant · session_01Q2c4dnbxyjFMBpAzFFfMdK | `feature/ux-enseignant-classe` | #775 | b748b5e3 → 5c7c67df | intégré (2026-12-05) |
| C Suivi d'un devoir + remédiation | executant · session_01Q2c4dqrrkg2YbmMCLyGV3i | `feature/ux-enseignant-suivi-devoir` | #776 | 2753f901 | intégré (2026-12-05, UDR-0194) |
| C' Correctif tests du suivi | executant · session_01Q2c4dpgeJytuQiYUZY2hfz | `fix/ux-enseignant-suivi-tests` | #779 | 837c84a9 → 8071701d | intégré (2026-12-05) |
| D Liste des cours | executant · session_01Q2c4dpAEEE7TXXXBYQRdke | `feature/ux-enseignant-cours` | #778 | edc40551d | intégré (2026-12-05) |
| E Retouches + code mort | autre pilote | `feature/ux-enseignant-retouches` | #777 | 856b20d06 | intégré (2026-12-05) |
| F Accès au suivi d'un devoir (droits) | autre pilote | `fix/ux-enseignant-suivi-matiere` | #780 | 8511700b → c0fc64baf | intégré (2026-12-06) |
| G Accueil v5, pastilles, sigles, menu du compte | executant · session_01Q2c4dqiEM8StbjTc2z6uS3 | `feature/ux-enseignant-accueil-v5` | #797 | 251a4df4 | fusionné (e6ab23e), Salle de révision en pastille comprise |
| H Fiches de cours sans puces de niveau | executant · session_01Q2c4dqiEM8StbjTc2z6uS3 | `feature/ux-enseignant-cours-sans-puces` | #798 | 7ffd5297 | intégré (2026-12-07, 5a309bb) |
| G' Pastille « Révisions » (libellé court) | executant · session_01Q2c4dqiEM8StbjTc2z6uS3 | `feature/ux-enseignant-pastille-revisions` | #800 | 30186e7d | intégré (2026-12-07, d862e04) |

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

- 2026-12-07 · Accueil v5, règle des pastilles (Inviter compté dans 8, dernière « Plus »), icône par niveau, sigles uniques, menu du compte — par le porteur.
- 2026-12-07 · `/courses` sans puces de niveau, groupes par niveau gardés — par le porteur.

Ouvertes : `## À trancher` de [`journal.md`](journal.md).

## Relais

- Lot, PR et SHA vérifié · A à H intégrés (#774, #775, #776, #779, #778, #777, #780, #797, #798, #800)
- Preuve et lien · lignes de preuve `bin/ci-quiet` dans chaque PR fusionnée
- Prochaine action et responsable · train vers Staging
- Blocage éventuel · aucun

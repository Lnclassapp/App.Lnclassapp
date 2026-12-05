# État — ux-compte-enseignant

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-05 · **Vague** : 1 · **Où on en est** : lots A, B, C validés et lancés ; maquette de la liste des cours (lot D) à faire.

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| A Accueil enseignant | executant · session_01Q2c4dmfodoeGCKp1PLJ1tq | `feature/ux-enseignant-accueil` | #774 | 3750617 | intégré (fusionnée par le porteur, 2026-12-05) |
| B Écran Classe | executant · (session à venir) | `feature/ux-enseignant-classe` | — | — | en cours (maquette validée 2026-12-05) |
| C Suivi d'un devoir + remédiation | executant · (session à venir) | `feature/ux-enseignant-suivi-devoir` | — | — | en cours (maquette validée 2026-12-05) |
| 4 Liste des cours | | | | | à lancer (après maquette validée) |
| 5 Retouches | | | | | à lancer (après maquette validée) |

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

Ouvertes : `## À trancher` de [`journal.md`](journal.md).

## Relais

- Lot, PR et SHA vérifié · lot A lancé, PR à venir
- Preuve et lien · —
- Prochaine action et responsable · orchestrateur : maquette de la liste des cours (lot D) ; suivre les PR des lots A, B, C
- Blocage éventuel · aucun

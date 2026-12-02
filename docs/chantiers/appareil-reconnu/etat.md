# État — appareil-reconnu

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-02 · **Vague** : unique · **Où on en est** : lots 0, A, B poussés dans #739 ; revue de sécurité faite (2 constats bas corrigés) ; CI sur 3ad3086b4 rouge, dont 2 échecs du chantier corrigés en 0658b9fa9, le reste vient de Develop (#737 : en-têtes HITL growth, FK growth_visits, avis yarn 1240992, websocket-driver, HomepageControllerTest CA-10, /teams/growth à 390 px). Pas de fusion sans retour du porteur.

## Lots

| Lot | Session | Branche | PR | SHA de tête vérifié | État |
|---|---|---|---|---|---|
| 0 — Socle | executant-lot | feature/appareil-reconnu | #739 | 8cc1a4b | PR prête |
| A — Retenir, révoquer, purger | executant-lot | idem | #739 | 1962cf8d8 | PR prête |
| B — Écran reconnu | executant-lot | idem | #739 | 131ce440c | PR prête |
| Corrections revue + CI | executant-lot | idem | #739 | 0658b9fa9 | PR prête |

## Décisions

Prises :

- 2026-12-02 · tous les rôles (sauf exclusion de sécurité), 3 comptes par appareil, « Déconnexion » garde, « Oublier » efface, 4 cases, empreinte hors chantier — par le porteur
- 2026-12-02 · jeton aléatoire haché, cookie HttpOnly/Secure/Lax, révocation code/numéro/récupération/oubli/90 jours — par l'orchestrateur (ADR-XXXX-appareil-reconnu)

Ouvertes : `script/docs/a_trancher` (second facteur de la direction ; Develop rouge hors chantier).

## Prochaine action

Develop rouge hors chantier à traiter à part ; puis `bin/ci-quiet` sur le head final, ligne de preuve dans la PR, captures au porteur, fusion sur son retour.

## Prompt de reprise

```
Orchestrateur de appareil-reconnu. Lis docs/chantiers/appareil-reconnu/etat.md, vérifie la PR #739 et l'état de Develop, relance bin/ci-quiet via verificateur-ci (Haiku) sur le head, colle la ligne de preuve, puis attends le retour du porteur pour fusionner.
```

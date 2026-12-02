# État — appareil-reconnu

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-02 · **Vague** : cadrage · **Où on en est** : memo, PRD, ADR, UDR et plan écrits en PR de cadrage ; six décisions ouvertes posées au porteur.

## Lots

| Lot | Session | Branche | PR | SHA de tête vérifié | État |
|---|---|---|---|---|---|
| 0 — Socle | | | | | à lancer |
| A — Retenir, révoquer, purger | | | | | à lancer |
| B — Écran reconnu | | | | | à lancer |

## Décisions

Prises :

- 2026-12-02 · tous les rôles (sauf exclusion de sécurité), 3 comptes par appareil, « Déconnexion » garde, « Oublier » efface, 4 cases, empreinte hors chantier — par le porteur
- 2026-12-02 · jeton aléatoire haché, cookie HttpOnly/Secure/Lax, révocation code/numéro/récupération/oubli/90 jours — par l'orchestrateur (ADR-XXXX-appareil-reconnu)

Ouvertes : `plan.md` § Décisions ouvertes.

## Prochaine action

Réponse du porteur aux décisions ouvertes, report dans `plan.md` et l'ADR, puis Lot 0 (`executant-lot`).

## Prompt de reprise

```
Orchestrateur de appareil-reconnu. Lis docs/chantiers/appareil-reconnu/etat.md, vérifie sur GitHub la PR de cadrage, reporte les réponses du porteur aux décisions ouvertes de plan.md, puis lance le Lot 0 avec executant-lot.
```

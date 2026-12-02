# État — dashboard-aarrr

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-02 · **Vague** : 0 (cadrage) · **Où on en est** : cadrage écrit (memo, PRD, 2 ADR, 1 UDR, plan en 9 lots), PR de cadrage ouverte ; aucun lot lancé, en attente des réponses du porteur

## Lots

| Lot | Session | Branche | PR | SHA de tête vérifié | État |
|---|---|---|---|---|---|
| Cadrage | cette session | `feature/dashboard-aarrr` | à ouvrir | — | PR prête |
| 0, A–I | — | — | — | — | à lancer après réponse du porteur |

## Décisions

Prises :

- 2026-12-02 · écran réservé à l'équipe ; attribution premier contact toujours gardée (cookie 400 j puis compte) — par le porteur

Ouvertes : `script/docs/a_trancher`, et les sections `## À trancher` des journaux des chantiers de la vague.

## Prochaine action

Réponse du porteur aux 7 décisions de `plan.md`, puis lancer le Lot 0 (`executant-lot`, Sonnet).

## Prompt de reprise

```
Orchestrateur de dashboard-aarrr. Lis docs/chantiers/dashboard-aarrr/etat.md et plan.md, vérifie sur GitHub la PR de cadrage, puis lance le Lot 0 avec executant-lot (Sonnet).
```

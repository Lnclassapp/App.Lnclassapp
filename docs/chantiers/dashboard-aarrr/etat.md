# État — dashboard-aarrr

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-02 · **Vague** : 3 terminée · **Où on en est** : lots 0 à H et correctifs (J) fusionnés dans `feature/dashboard-aarrr`, PR #740 prête vers `Develop` ; reste le Lot I (retrait de l'ancien code), après recette et feu vert de la session parente

## Lots

| Lot | Branche | SHA | État |
|---|---|---|---|
| 0, A à F, G, H | `feature/dashboard-aarrr-lot-*` | fusionnés | faits |
| J (correctifs CI et revues) | `feature/dashboard-aarrr` | `2308b13ac` | fait |
| I (retrait Pilotage/Croissance) | — | — | à lancer après recette de l'écran |

PR #740 : tête `6860421bf`. `bin/ci-quiet` : seuls échecs déjà sur Develop (avis yarn 1240992, gem websocket-driver) ; tests système verts. Revues sécurité, échecs avalés, tests : passées et corrigées.

## Décisions

Prises : voir `plan.md` § Décisions.

Ouvertes (journal, « À trancher ») :
- **non réversible** : annuler une carte activée (sinon `card_cancelled` jamais écrit) ;
- **non réversible (schéma)** : table d'agrégat par élève si l'écran doit passer sous 400 ms à froid ;
- le reste est réversible, option prudente appliquée.

## Prochaine action

Feu vert de la session parente pour fusionner #740 dans `Develop`, recette de l'écran avec les captures, puis Lot I. Mesurer la durée de la reprise (`rake analytics:backfill`) sur une copie de Develop.

## Prompt de reprise

```
Orchestrateur de dashboard-aarrr. Lis docs/chantiers/dashboard-aarrr/etat.md et le journal (« À trancher »), vérifie la PR #740, puis lance le Lot I avec executant-lot (Sonnet) une fois la recette faite.
```

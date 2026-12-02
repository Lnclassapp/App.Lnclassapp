# État — dashboard-aarrr

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-02 · **Vague** : 3 terminée · **Où on en est** : lots 0 à H et correctifs (J) fusionnés dans `feature/dashboard-aarrr`, PR #740 prête vers `Develop` ; reste le Lot I (retrait de l'ancien code), après recette et feu vert de la session parente

## Lots

| Lot | Branche | SHA | État |
|---|---|---|---|
| 0, A à F, G, H | `feature/dashboard-aarrr-lot-*` | fusionnés | faits |
| J (correctifs CI et revues) | `feature/dashboard-aarrr` | `2308b13ac` | fait |
| K (agrégat par élève, vitesse) | `feature/dashboard-aarrr` | `d96130bc6` | fait ; revue sécurité sans faille, doc d'effacement `8f8734d35` |
| I (retrait Pilotage/Croissance) | — | — | à lancer après recette de l'écran |

PR #740 : tête `8f8734d35`. `bin/ci-quiet` (sur `d96130bc6`) : seuls échecs déjà sur Develop (avis yarn 1240992, gem websocket-driver) ; tests système verts. Revues sécurité, échecs avalés, tests : passées et corrigées.

## Décisions

Prises : voir `plan.md` § Décisions.

Tranchées par le porteur : carte activée annulable, dans un chantier séparé plus tard (`card_cancelled` inchangé) ; table d'agrégat par élève, faite (Lot K). Mesure à froid, 1 M d'événements : chaque bloc sous 400 ms avec un jour en cours normal, somme des quatre ~950 ms (avant ~1,7 s) ; descendre plus bas demande des agrégats par cohorte et par jour, nouveau lot. Mise en service : rejouer le rollup depuis le premier jour.

Ouvertes (journal, « À trancher ») : règle d'effacement par utilisateur du journal et des faits (réversible, rien n'est purgé) ; le reste est réversible, option prudente appliquée.

## Prochaine action

Attendre la fusion de #741 (Develop rouge) ; puis mettre #740 à jour avec Develop, relancer `bin/ci-quiet` et donner la ligne « Preuve : » à la session parente. Feu vert de la session parente pour fusionner #740 dans `Develop`, recette de l'écran avec les captures, puis Lot I. Mesurer la durée de la reprise (`rake analytics:backfill`) sur une copie de Develop.

## Prompt de reprise

```
Orchestrateur de dashboard-aarrr. Lis docs/chantiers/dashboard-aarrr/etat.md et le journal (« À trancher »), vérifie la PR #740, puis lance le Lot I avec executant-lot (Sonnet) une fois la recette faite.
```

# État — mp-fiches-invitees

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-03 · **Vague** : unique (lots 0, A, B, C) · **Où on en est** : les quatre lots sont fusionnés dans `Develop` ; phase 5 jouée, un défaut de mesure corrigé dans la PR de preuve ; reste le passage par le train vers `Staging`.

## Lots

| Lot | Session | Branche | PR | SHA de tête vérifié | État |
|---|---|---|---|---|---|
| 0 · campagnes, adresse courte, groupe WhatsApp | orchestrateur, puis second agent | `feature/mp-fiches-invitees-lot-0` | [#755](https://github.com/Lnclassapp/App.Lnclassapp/pull/755) | `e4a4455a` (`bin/ci-quiet` niveau pr vert, 2026-12-03 18:01) | fusionné (`212ed343`) |
| A · correction invitée, demande de fiche, fiche imprimable | second agent | `feature/mp-fiches-invitees-lot-a`, intégré à #755 | [#755](https://github.com/Lnclassapp/App.Lnclassapp/pull/755) | `e4a4455a` | fusionné |
| B · entrée élève depuis « Plus » | second agent | `feature/mp-fiches-invitees-lot-b`, intégré à #755 | [#757](https://github.com/Lnclassapp/App.Lnclassapp/pull/757) fermée, contenu dans #755 | `e4a4455a` | fusionné |
| C · mesure (Croissance · Fiches de révision) | second agent | intégré à #755 | [#755](https://github.com/Lnclassapp/App.Lnclassapp/pull/755) | `e4a4455a` | fusionné |

Les quatre lots ont été réunis dans une seule PR (#755), fusionnée le 2026-12-03 à 18:02.

## Décisions

Prises :

- 2026-12-03 · Format de remise : fiche web imprimable — par le porteur.
- 2026-12-03 · Lecture des numéros : l'équipe Lnclass seule — par le porteur.
- 2026-12-03 · Lots partagés entre deux agents ; un seul pilote pour #755 — par le porteur.

Ouvertes : `## À trancher` du [journal](journal.md) (5 entrées du lot 0, options prudentes appliquées), et `script/docs/a_trancher`.

## Prochaine action

Phase 5 jouée le 2026-12-03 (journal, « Phase 5 · Contradiction empirique ») : parcours invité, entrée élève et mesure conformes, sauf l'ouverture de la fiche imprimable, jamais mesurée après un clic (préchargement Turbo) ; corrigé sur `fix/mp-fiches-invitees-prefetch-impression`. Après sa fusion : passage par le train vers `Staging`. Le porteur confirme ou corrige les 5 décisions ouvertes du lot 0 avant de publier la première campagne.

## Prompt de reprise

```
Orchestrateur de mp-fiches-invitees. Lis docs/chantiers/mp-fiches-invitees/etat.md, vérifie sur GitHub que #755 est bien dans Develop et où en est le train vers Staging, puis : vérifie la fusion de la PR de preuve (préchargement de la fiche imprimable), suis le train vers Staging et relève les décisions ouvertes du journal.
```

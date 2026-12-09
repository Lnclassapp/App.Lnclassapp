# État — installation-nouveaux-inscrits

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Mis à jour une fois, en fin de session ; toute session d'orchestration commence par le lire. Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-09 · **Vague** : unique · **Où on en est** : livré en production le 2026-12-09

## Lots

| Lot | Responsable · session | Branche | PR de chantier | SHA vérifié | État |
|---|---|---|---|---|---|
| A | executant-lot | `fix/installation-nouveaux-inscrits` | #853 | `7f6f6875` | intégré |

## Livraison

| Jalon | Date et heure | SHA ou lien | Verdict |
|---|---|---|---|
| Preuve PR | 2026-12-09 22:10 | `bin/ci-quiet` pr vert sur `7f6f6875` | vert |
| Recette Staging | 2026-12-09 | train #854, Staging `f2ed9c0a` ; élève et enseignant à 390 px | vert |
| Vérification production | 2026-12-09 | #855, main `caa49349`, run 48421443808, lnclass.com/up → 200 | vert |

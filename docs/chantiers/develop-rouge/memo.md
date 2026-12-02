# Memo — Develop rouge après la croissance (#737)

| | |
|---|---|
| **Type de cycle** | bugfix |
| **Statut** | en cours |
| **Ouvert le** | 2026-12-02 |
| **Branche** | `bugfix/develop-rouge` |
| **Programme** | — |

---

## Symptôme

Sur `origin/Develop` = `a7df5c8` (après #737), `bin/ci-quiet` est rouge et bloque la PR #739. Les six points étaient réels sur Develop seul : en-têtes HITL manquants, avis yarn 1240992 échu, `websocket-driver` 0.8.2 (GHSA-pf93-24xc-xgxc), `growth_visits.student_id` en `:nullify`, requête `growth_visits` dans `CA-10`, `/teams/growth` qui déborde à 390 px.

## Décisions

- `growth_visits.student_id` reste `:nullify` (visite anonyme d'abord, la ligne survit à l'effacement du compte) : ajouté à `NULLIFIES`, pas de migration.
- `CA-10` : la visite anonyme est la seule écriture permise ; aucun compte n'est touché.
- Avis 1240992 : `braces` reste en 3.0.3 ; réexamen au 2026-12-16.
- Deux échecs de plus trouvés par la CI et corrigés : compte des modèles Orm (58), couverture de branches de `Teams::GrowthController`.

## À trancher

- `Teams::CrmJournalTest` (CA-11 et « follow-up dated in the past ») échoue à chaque suite système complète, passe seul. Non touché par ce chantier ; à vérifier sur Develop seul (instabilité sous charge ou défaut propre, frame turbo du journal CRM).

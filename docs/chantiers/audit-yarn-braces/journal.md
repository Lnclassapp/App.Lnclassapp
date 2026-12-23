# Journal — L'audit Yarn bloque toute la CI sur une faille de braces sans correctif

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-10-03 | Ignorer l'avis `1240992` jusqu'au 2026-10-17, sous garde-fou daté | Porteur : option 1 ; aucune version corrigée, dépendance de build seulement | Non |
| 2026-10-19 | Report du réexamen au 2026-10-31 | `braces` reste en 3.0.3 (dernière version publiée) ; `yarn npm audit --environment production` ne remonte rien : l'avis ne touche que le build, pas le runtime servi | Non |
| 2026-11-01 | Report du réexamen au 2026-11-15 | `npm view braces` : 3.0.3 reste la dernière version (modifiée le 2024-09-18) ; la date passée rougissait la CI de toutes les branches | Non |
| 2026-12-23 | La date de réexamen ne bloque plus les PR ; contrôle chaque lundi (`avis-yarn.yml`), qui ouvre une issue | Porteur ; la date passée a rougi toutes les PR vers Develop pour la quatrième fois. `braces` 3.0.3 reste la dernière version. Prochain réexamen le 2027-01-18 | Non |

## Ce qui a dérapé

- Rien dans ce chantier. L'échec a été vu sur les PR #144 (blog) et #154 (retrait de debugbar), qui ne touchaient pas aux dépendances JavaScript.

## Dette laissée derrière

| Quoi | Pourquoi reporté | Chantier de suivi |
|---|---|---|
| Retirer la dérogation dès que `braces` publie une version corrigée (puis `yarn up braces`) | Aucune version corrigée le 2026-10-03 | Issue ouverte par `avis-yarn.yml` à la date de réexamen |

## Clôture

| | |
|---|---|
| **Livré le** | — |
| **PR** | à venir |

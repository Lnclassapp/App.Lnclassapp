# `js/` — Lnclass en TypeScript

Le passage de Rails à TypeScript se prépare ici, à côté de Rails. **Rien de ce dossier ne sert aux élèves aujourd'hui** : l'image Rails l'ignore. Le plan : [feuille de route](../docs/chantiers/migration-typescript/feuille-de-route.md). Les règles du code : [`CONVENTIONS.md`](CONVENTIONS.md).

| Dossier     | Ce que c'est                                                                                                                                                                                                                                          | Après l'essai |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `packages/` | Le socle : `grader` (le correcteur, mêmes notes que Rails), `rails-compat` (lire et écrire les cookies, jetons et secrets de Rails), `domain`, `db`                                                                                                   | **Gardé**     |
| `apps/`     | Le site porté de Rails, s'il est commencé                                                                                                                                                                                                             | **Gardé**     |
| `trial/`    | L'essai sur téléphone : `contract` (ce que le téléphone et le serveur se disent), `queue` (la file des copies), `api`, `app` (la PWA), `deploy`, `dry-run` (l'essai à blanc sur les secrets), `rehearsal` (la répétition de la bascule sur une copie) | **Jeté**      |
| `tools/`    | Les outils du chantier : `compare` (Rails et TypeScript côte à côte)                                                                                                                                                                                  | Selon le plan |

- Faire l'essai sur ton téléphone : [`trial/README.md`](trial/README.md).
- Mettre l'essai en ligne : [`trial/deploy/README.md`](trial/deploy/README.md).

## Commandes

Il faut Node 26 ([`.node-version`](.node-version)) et PostgreSQL. Depuis `js/` :

| Commande                                 | Rôle                                                                        |
| ---------------------------------------- | --------------------------------------------------------------------------- |
| `npm install --global pnpm@10.28.0`      | Installer pnpm, une fois                                                    |
| `pnpm install`                           | Installer les dépendances                                                   |
| `pnpm lint` · `pnpm types` · `pnpm test` | Style, types, tests                                                         |
| `pnpm --filter @lnclass/trial-app build` | Construire l'app. À faire avant `types` : il écrit les routes et les styles |

Les tests de l'essai veulent un rôle PostgreSQL à eux : `CREATE ROLE trial LOGIN CREATEDB PASSWORD 'trial'` (machine locale seulement).

**Versions figées.** pnpm refuse une version publiée depuis moins de 3 jours : on prend la précédente, on ne contourne pas.

**CI.** [`essai-js.yml`](../.github/workflows/essai-js.yml) joue les builds, le style, les types et les tests, dossier par dossier, puis les parcours de la PWA dans Chromium, contre un faux serveur (les pannes) et contre la vraie API. `pr.yml` l'appelle quand un fichier de la liste `typescript` de [`contextes.yml`](../script/ci/contextes.yml) change, `ci.yml` toujours avant la production. [`tools/protections`](tools/protections) garde le circuit, les images, les sauvegardes et les déploiements ; `packages/db/test` garde la base.

# Guide Opérationnel Lnclass

Lnclass est une plateforme éducative (LMS) en Rails 8, construite en **architecture hexagonale (DDD)** pour isoler le métier des détails techniques.

> 📖 **La documentation fait autorité : [`docs/README.md`](docs/README.md).**
> Ce fichier n'en est que le raccourci. En cas de contradiction, `docs/` gagne.

---

## Communication avec le porteur

**Réponses courtes.** Pendant le travail, ne montrer que l'essentiel : le résultat, ce qui bloque, ce que le porteur doit décider. Pas de récit des étapes ni des détails techniques, sauf s'il les demande.

**PR prêtes.** Une PR sans conflit avec sa base s'ouvre directement « prête », jamais en brouillon.

**Une PR, un pilote.** Seul l'assigné GitHub d'une PR pousse sur sa branche. Avant de toucher une PR, on vérifie son assigné : si c'est quelqu'un d'autre, on commente sans pousser. Règle complète : [`docs/guide/conventions.md`](docs/guide/conventions.md#une-pr-un-pilote).

**Captures d'écran.** Tout travail d'interface (UI/UX) se montre au porteur en images : chaque écran modifié à 390 px (téléphone) et sur ordinateur, menus ouverts si besoin. Les captures sont envoyées, jamais commitées.

**Zéro question en fin de session.** Une session lancée par une autre surveille d'office sa PR et ne finit jamais sur une question. Une décision réversible non tranchée : appliquer l'option prudente et l'écrire dans `## À trancher` du journal du chantier. Une décision non réversible (droits, données, sécurité) : s'arrêter sur ce seul point, l'écrire au même endroit. L'orchestrateur regroupe les décisions bloquantes en un seul `AskUserQuestion` avant le lancement des lots concernés ; la boîte de décisions de 12 h relève le reste. Règle complète : [`docs/workflows/contrat-de-session.md`](docs/workflows/contrat-de-session.md).

**Secrets.** Jamais dans le chat : ni token, ni PIN, ni code. Les secrets sont dans les variables de l'environnement Claude Code (`RAILWAY_API_TOKEN`, `LNCLASS_TEAM_CONTACT`, `LNCLASS_TEAM_PIN`) ; s'il en manque une, la session donne son nom et ne la demande pas. **Seule exception** (décision du porteur, 2026-11-14) : le code de vérification à usage unique (double facteur, 6 chiffres) que le porteur envoie lui-même pour une action qu'il vient de demander, avec le compte « Agent Claude ». Il est utilisé tout de suite, jamais recopié ni écrit dans un fichier, un commit, une PR ou un journal, et jamais redemandé de la propre initiative de la session. Les comptes de recette élève, enseignant et direction sont ceux du jeu standard (PIN `2468`).

---

## Sobriété de tokens

Chiffres et preuves : [`docs/chantiers/sobriete-tokens/memo.md`](docs/chantiers/sobriete-tokens/memo.md).

- **Une session par chantier**, 40 commits au maximum : au-delà, on ouvre une nouvelle session.
- **Un commit par lot**, documentation du lot comprise. Pas de commit qui ne touche que `docs/` en cours de lot.
- **Index** ADR / UDR et index des chantiers : générés par `script/docs/build_index`, que le pre-commit lance dès qu'un memo ou une décision est commité ; jamais édités à la main, jamais commités seuls. Les numéros d'ADR et d'UDR se posent à la fusion (`--number`), en comptant ceux d'`origin/Develop`.
- **Orchestrateur court** ([`docs/workflows/orchestrateur.md`](docs/workflows/orchestrateur.md)) : une session d'orchestration par vague ou par jour, jamais par programme. Elle commence par lire `docs/chantiers/<slug>/etat.md` et finit en le mettant à jour, en un commit.
- **PR ou commit direct** : PR pour le code applicatif, `config/`, `db/`, hooks, `bin/`, `.github/`, `.claude/settings.json` ; commit direct sur `Develop` seulement pour de la documentation seule. Une PR par chantier et par jour : **une branche vit moins d'un jour** (conventions §3).
- **Pas de fusion sans preuve** : vers `Develop`, la ligne de preuve de `bin/ci-quiet` local est écrite dans la PR avant la fusion ; vers `Staging` et `main`, c'est le statut `ci` de GitHub (ADR-0069, ADR-0107).
- **La CI suit ce que la PR touche** (ADR-0107) : entre deux lots, tests des fichiers touchés et `bin/system-changed` ; `bin/ci-quiet` une fois, sur le head final, après les revues. Il choisit le niveau (doc, pr, train), ne rejoue ni un code déjà vert ni une étape déjà verte pour ses entrées, et affiche la ligne de preuve à coller dans la PR. **Jamais `--full` vers `Develop`.** **La suite complète ne tourne qu'une fois par train** : sur GitHub, à la PR vers `Staging`, en tâches parallèles de 5 minutes au plus. Aucune tâche de CI ne dépasse 5 minutes.
- **`bin/ci-quiet`** à la place de `bin/ci` pour les sessions d’agent : verdict, étapes en échec et 30 dernières lignes ; le journal complet est dans `tmp/ci.log`.
- **Sous-agents de revue** (`security-reviewer`, `silent-failure-hunter`, `pr-test-analyzer`) : une fois par PR, sur le diff final, et seulement au-delà de 150 lignes ou si un use case, une policy, une route ou un téléversement est touché. Une revue tient en 5 minutes : 600 lignes de code au plus par agent, au-delà une part par contexte borné en parallèle ; on lui donne le verdict de la CI, qu'elle ne rejoue pas.
- **Menace écrite d'abord** pour tout code qui lit un fichier envoyé par un utilisateur (image, import) : 6 corrections JPEG successives en ont montré le coût.
- **Mesure le 1er du mois** ([`docs/workflows/mesure.md`](docs/workflows/mesure.md)) : `script/mesure/sobriete`. Une règle qui ne fait pas bouger son chiffre en deux mois est retirée.
- **Charger à la demande** : `docs/guide/architecture.md` et `glossaire.md` seulement si la tâche l'exige.

---

## Choix du modèle

Règle et table : [`docs/workflows/README.md`](docs/workflows/README.md#quel-modèle-pour-quel-rôle), décision [ADR-0104](docs/decisions/adr/0104-routage-des-modeles-par-role.md).

- **Opus** : l'orchestrateur (cadrage, décisions, arbitrage, fusions qui ne sont pas de routine), les sous-agents de revue (`security-reviewer`, `silent-failure-hunter`, `pr-test-analyzer`) et le `validateur-pedagogique` des leçons, qui tranche avant la PR ce qu'on laissait à un enseignant.
- **Sonnet** : l'exécution d'un lot déjà cadré (`executant-lot`), tests et corrections compris ; les fusions de routine vers `Develop` (`fusionneur`).
- **Haiku** : les vérifications pures (`verificateur-ci` : `bin/ci-quiet`, tests système relancés, verdict).
- **Déléguer à Haiku** la recherche (trouver un fichier, lire du code ou un journal) à l'agent `Explore`, et les tâches mécaniques hors lot (lancer une commande et lire sa sortie, renommer un fichier de doc) à l'agent `chores`. Jamais le code de `app/` : c'est `executant-lot`.
- Le plus petit modèle qui fait le travail ; on monte d'un cran dès qu'il faut du jugement (sécurité, concurrence, architecture, décision métier).
- Appliquer : `model:` dans `.claude/agents/`, paramètre `model` à l'appel d'un agent, `/model` pour la session.

---

## Avant de coder

**Tout travail suit [`docs/workflows/README.md`](docs/workflows/README.md)** — c'est le seul processus valide, en 5 phases : Cadrer → Décider → Planifier → Exécuter → Prouver.

Le travail vit dans [`docs/chantiers/<slug>/`](docs/chantiers/). Un chantier sans dossier n'existe pas.

```
/feature <slug>    /bugfix <slug>    /refactor <slug>    /optimize <slug>
/retouche <slug>   petit changement sans règle métier : PR directe, sans memo ni UDR
```

---

## Stack

- **Backend** : Rails 8.1+ · Ruby 3.4+ · PostgreSQL
- **Frontend** : Tailwind v4 (CSS-first, bloc `@theme`) · Hotwire (Turbo/Stimulus)
- **Assets** : Propshaft + jsbundling (esbuild) + cssbundling
- **Tests** : Minitest

## Commandes

| Commande | Rôle |
|---|---|
| `bin/setup` | Setup complet de l'environnement (idempotent) |
| `bin/dev` | Serveur de développement (Rails + watch assets) |
| `bin/tester-pr <PR>` | Une PR sur la machine du porteur : code, migrations, comptes fictifs, `bin/dev` (`--telephone`, `--demo`) |
| `bin/rails test` | Lance les tests |
| `bin/ci` | Pipeline complet en local, comme la CI |
| `bin/rubocop` | Vérifie le style Ruby (`-A` pour corriger) |
| `bin/brakeman` | Analyse de sécurité |
| `yarn build` / `yarn build:css` | Compile JS / CSS |

---

## Architecture

| Couche | Emplacement | Rôle |
|---|---|---|
| **Domaine** | `app/domain/` | Cœur métier en **Ruby pur** : `entities/`, `use_cases/`, `ports/`, `dtos/`, `policies/` |
| **Infrastructure** | `app/infrastructure/` | `repositories/` (adaptateurs des ports), `orm/` (ActiveRecord), `queries/` (lecture, CQRS) |
| **Delivery** | `app/controllers/` | Transforme les params, appelle le use case, décide du rendu. Zéro logique métier. |
| **UI** | `app/views/`, `app/javascript/` | Vues ERB, Turbo Streams, contrôleurs Stimulus |

**Contextes bornés** : `assessment`, `catalog`, `classroom`, `communication`, `crm`, `identity`, `school`.

Patterns de code par couche : [`docs/blueprints/`](docs/blueprints/)

## Les règles d'or

1. **Zéro couplage** — le domaine n'importe jamais `ActiveRecord`, `ApplicationRecord` ni `Orm::`. Ce n'est pas une consigne : le pre-commit et la CI refusent le commit.
2. **Tout est namespacé par contexte borné.** Un fichier à la racine de `entities/` ou `repositories/` est du legacy à migrer.
3. **I18n** — locale par défaut `:fr`, toujours `t(".key")`. Code en anglais, interface en français.
4. **En-tête HITL** — 3 lignes en tête de chaque fichier de `app/`. Format dans [`docs/guide/conventions.md`](docs/guide/conventions.md#5-en-tête-hitl).

Conventions complètes (nommage, branches, commits, format des lots) : [`docs/guide/conventions.md`](docs/guide/conventions.md)

---

## Index documentation

| Besoin | Où aller |
|---|---|
| Comprendre l'architecture | [`docs/guide/architecture.md`](docs/guide/architecture.md) |
| Arriver dans l'équipe | [`docs/guide/onboarding.md`](docs/guide/onboarding.md) |
| Connaître le vocabulaire métier | [`docs/guide/glossaire.md`](docs/guide/glossaire.md) |
| Suivre un cycle de travail | [`docs/workflows/README.md`](docs/workflows/README.md) |
| Retrouver une décision technique | [`docs/decisions/adr/`](docs/decisions/adr/) |
| Retrouver une décision d'interface | [`docs/decisions/udr/`](docs/decisions/udr/) |
| Créer ou relire un écran de l'élève (style Wave) | skill [`ecrans-wave`](.claude/skills/ecrans-wave/SKILL.md) |
| Écrire un fichier d'une couche donnée | [`docs/blueprints/`](docs/blueprints/) |

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).

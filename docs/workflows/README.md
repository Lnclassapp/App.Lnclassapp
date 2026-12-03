# Le workflow Lnclass

> **C'est le seul processus de développement valide.** Les workflows de la v1 (`docs/WORKFLOW.md`, `docs/STANDARD/workflow.md`, `CHEATSHEET.md`) sont gelés dans [`../archives/`](../archives/) et ne font plus foi.

Tout travail sur Lnclass — une feature, un bug, un refactoring, une optimisation — suit les mêmes **5 phases**. Ce qui change d'un type de cycle à l'autre, ce n'est pas la nature des phases, c'est leur **poids** : voir la [table de routage](#table-de-routage) plus bas.

---

## Les 5 phases

```
1. CADRER  ──►  2. DÉCIDER  ──►  3. PLANIFIER  ──►  4. EXÉCUTER  ──►  5. PROUVER
   memo.md        prd.md            plan.md           le code          la PR
                  ADR / UDR         graphe de lots
```

### Phase 1 — CADRER

**Produit** : `docs/chantiers/<slug>/memo.md`

On part d'une idée brute et on élimine les zones d'ombre **avant** de parler technique.

1. Écrire le memo : le problème, pour qui, pourquoi maintenant, ce qui est hors périmètre.
2. **Se faire griller** : une session de questions-réponses adverses sur les specs, les cas limites, les règles métier. L'objectif n'est pas de valider l'idée, c'est de la casser pendant qu'elle est encore gratuite à changer.
3. Mettre le memo à jour avec ce que le grill a révélé.

> Un memo qui sort du grill inchangé signifie que le grill a été mal fait.

### Phase 2 — DÉCIDER

**Produit** : `prd.md` + un [ADR](../decisions/adr/) si l'architecture bouge + une [UDR](../decisions/udr/) si l'interface bouge

1. **PRD** — figer les specs : contexte, acteurs et permissions, parcours utilisateur, critères d'acceptation vérifiables.
2. **ADR** — dès qu'un choix technique engage l'avenir (nouveau port, stratégie de persistance, dépendance, changement de contrat). Un ADR se relit dans deux ans : il dit le *contexte* et les *conséquences*, pas seulement la décision.
3. **UDR** — dès qu'une vue est créée ou modifiée. L'UDR n'est pas un compte-rendu, c'est une **consigne exécutable par un agent** : quels tokens, quels états, quel comportement Turbo, quelle accessibilité.

Les décisions se prennent **maintenant**, pas après le code. Un ADR écrit une fois le code livré ne décide rien, il justifie.

### Phase 3 — PLANIFIER

**Produit** : `plan.md` — un graphe de lots au [format gelé](../guide/conventions.md#6-format-dun-lot)

Le découpage est **vertical** : un lot = un cas d'usage complet, de la migration au pixel.

```
Lot 0 — SOCLE (séquentiel, court)
  migration · entités · PORTS (contrats gelés) · fichiers partagés
  (routes.rb, locales, layouts, navigation)
  ↓
  ├─► Lot A « cas d'usage 1 »   ┐
  ├─► Lot B « cas d'usage 2 »   ├─  en parallèle, fichiers disjoints
  └─► Lot C « cas d'usage 3 »   ┘
```

Trois règles :
1. **Le Lot 0 gèle les contrats.** Les lots verticaux implémentent les ports, ils ne les redéfinissent pas.
2. **Les fichiers partagés appartiennent au Lot 0.** C'est là que sont les vraies collisions.
3. **Deux lots parallèles ne listent jamais le même fichier.** Si ça arrive, le fichier remonte au Lot 0.

**On ne décide pas d'un nombre d'agents.** Le nombre d'agents est égal au nombre de lots sans dépendance en attente. Chacun travaille dans son worktree git isolé.

### Phase 4 — EXÉCUTER

**Produit** : le code

L'ordre est imposé par l'architecture hexagonale, **à l'intérieur de chaque lot** :

| Ordre | Couche | Contrainte |
|---|---|---|
| 1 | **Test** | Écrit avant le code, et il doit **échouer** — un test qui passe du premier coup ne prouve rien |
| 2 | **Domaine** (`app/domain/`) | Ruby pur. Zéro ActiveRecord. Le pre-commit le vérifie. |
| 3 | **Infrastructure** (`app/infrastructure/`) | Migrations, modèles `Orm::`, repositories implémentant les ports |
| 4 | **Delivery** (`app/controllers/`) | Transforme les params, appelle le use case, décide du rendu. Zéro logique métier. |
| 5 | **UI** (`app/views/`, `app/javascript/`) | Régie par l'UDR |

Chaque fichier créé porte son [en-tête HITL](../guide/conventions.md#5-en-tête-hitl) de 3 lignes.

### Phase 5 — PROUVER

**Produit** : une PR qui passe

C'est la phase que la v1 n'avait pas, et c'est celle qui manquait le plus.

1. **Contradiction empirique** — un rôle distinct de celui qui a écrit le code **exécute** : il lance les tests, ouvre l'application, refait le parcours, mesure. Il ne relit pas le code, il le met à l'épreuve.
2. **Les portes** — pureté du domaine, rubocop, tests, parcours système, brakeman. Voir [ce qui bloque](../guide/conventions.md#7-ce-qui-bloque).
3. **La preuve suit ce que la PR touche ; la CI complète tourne par train** ([ADR-0107](../decisions/adr/0107-la-preuve-d-une-pr-suit-ce-qu-elle-touche.md)). Entre deux lots : les tests des fichiers touchés, et `bin/system-changed` quand le lot touche une vue, un contrôleur, un composant, du CSS ou du Stimulus ([onboarding §4](../guide/onboarding.md)). `bin/ci-quiet` se joue une fois par PR, sur son head final, après les revues : il choisit le niveau (**doc** : Markdown seul, les gardes ; **pr** : `lint`, `security`, les tests du périmètre et `bin/system-changed`, qui choisit les tests système par la carte de ce qu'ils exécutent, dans 240 s ([ADR-0127](../decisions/adr/0127-carte-des-tests-systeme.md)) ; **train** : tout `bin/ci`) et ne rejoue ni un code déjà vert ni une étape déjà verte pour ses entrées (ADR-0111) ; jamais `--full` vers `Develop`. La suite complète ne tourne qu'**une fois par train**, sur GitHub, à la PR de promotion vers `Staging`, en tâches parallèles de 5 minutes au plus. À chaque promotion, `script/ci/record_system_map` retrace la carte (`script/ci/system_map.yml`, 7 min sur 4 cœurs). `bin/ci-quiet --plan` dit ce que la branche doit.
4. **PR unique** vers `Develop`, référençant le chantier, l'ADR et l'UDR.
5. **Clôture** — `journal.md` du chantier mis à jour : ce qui a été appris, ce qui a dérapé, ce qui reste ouvert.

> Un reviewer qui lit du code ne prouve rien. Un challenger qui l'exécute prouve.

---

## Pilote de livraison

Le [pilote de livraison](pilote-livraison.md) précise le mandat de lancement, la réservation des lots, le relais de session et les mesures jusqu'à la production. Il s'appuie sur les cinq phases et les portes de sortie du cycle choisi.

## Table de routage

Toutes les phases existent toujours. Leur poids change.

| | **Feature** | **Bugfix** | **Refactoring** | **Optimisation** | **Hotfix** |
|---|---|---|---|---|---|
| **1. Cadrer** | Memo + grill complet | Symptôme + reproduction | Motif du refactoring, périmètre gelé | Mesure **avant**, chiffrée | Constat, 3 lignes |
| **2. Décider** | PRD + ADR si archi + **UDR si vue** | ADR seulement si la cause est architecturale | **ADR obligatoire** | ADR si le contrat change | Aucun — rattrapé après |
| **3. Planifier** | Graphe de lots complet | Souvent un seul lot | Lots par zone, iso-comportement | Un lot par optimisation mesurable | Pas de plan |
| **4. Exécuter** | Toutes les couches | **Test de reproduction rouge d'abord** | **Characterization tests d'abord** | Le bench sert de test | Correctif minimal |
| **5. Prouver** | Challenger empirique | Le test de reproduction passe au vert | Le challenger vérifie que **rien** n'a changé fonctionnellement | **Bench après, chiffré.** Pas de chiffre = rejet | Vérification manuelle + chantier de suivi obligatoire |

Détail de chaque cycle : [`feature.md`](feature.md) · [`bugfix.md`](bugfix.md) · [`refactoring.md`](refactoring.md) · [`optimisation.md`](optimisation.md) · [`hotfix.md`](hotfix.md)

### En dessous des cycles : la retouche

Un petit changement **sans règle métier** (libellé, espacement, icône, faute, classe CSS ; ≤ 3 fichiers hors tests, aucun use case, policy, route, migration ni motif d'interface nouveau) prend le chemin court : [`retouche.md`](retouche.md). Pas de memo ni d'UDR, une PR directe, une ligne dans le journal du chantier parent ; la preuve (`bin/ci-quiet`, captures pour une vue) reste obligatoire.

### Au-dessus des cycles : le programme

Quand l'objectif ne tient pas dans un seul graphe de lots — une refonte, un nouveau dépôt, un contexte borné construit de zéro — on ouvre un **programme** : [`programme.md`](programme.md). Il ajoute une phase 0 d'amorçage du dépôt, planifie **par vagues** et ouvre, vague par vague, des chantiers ordinaires qui suivent la table ci-dessus sans exception.

---

## Les interdits

Quel que soit le cycle :

- **Patcher un bug sans test de reproduction.** Le test s'écrit avant le correctif et doit échouer.
- **Refactoriser et changer le comportement dans le même lot.** Un refactoring qui change un comportement est une feature déguisée.
- **Optimiser sans mesure avant et après.** Sans chiffres, ce n'est pas une optimisation, c'est une intuition.
- **Écrire une vue sans UDR.** C'est ce qui produit des interfaces incohérentes d'une session à l'autre.
- **Livrer sans qu'un rôle distinct ait exécuté le résultat.**
- **Pousser sur une PR dont on n'est pas l'assigné.** Une PR, un pilote ([conventions §3](../guide/conventions.md#une-pr-un-pilote)).

---

## Quel modèle pour quel rôle

Règle : **le plus petit modèle qui fait le travail** ; on monte d'un cran quand la tâche exige du jugement (sécurité, concurrence, architecture, décision métier). Décision : [ADR-0104](../decisions/adr/0104-routage-des-modeles-par-role.md).

| Rôle | Modèle |
|---|---|
| Orchestrateur (session principale) : cadrage, décisions, arbitrage des revues, fusions qui ne sont pas de routine ; une session par vague ou par jour, état dans `etat.md` ([`orchestrateur.md`](orchestrateur.md)) | **Opus** |
| Sous-agents de revue : `security-reviewer`, `silent-failure-hunter`, `pr-test-analyzer` | **Opus** |
| Validateur pédagogique des leçons (`validateur-pedagogique`) : tranche avant la PR chaque point qu'on aurait laissé à un enseignant (fait, programme, niveau, barème, méthode, figures) ([ADR-XXXX](../decisions/adr/0135-validateur-pedagogique-agent.md)) | **Opus** |
| Agents d'exécution (`executant-lot`) : lots, tests et corrections à partir d'un plan cadré | **Sonnet** |
| Fusions de routine vers `Develop` (`fusionneur`) : conditions vérifiées une à une, aucune manquante ([`orchestrateur.md`](orchestrateur.md#3-qui-fait-quoi)) | **Sonnet** |
| Vérifications pures (`verificateur-ci`) : `bin/ci-quiet`, tests système relancés, verdict | **Haiku** |
| Recherche de code (`Explore`) : trouver un fichier, lire du code ou un journal | **Haiku** |
| Tâches mécaniques hors lot (`chores`) : lancer une commande, lire un journal, renommer un fichier de doc ; jamais le code de `app/` | **Haiku** |

Où l'appliquer : le champ `model:` du frontmatter de chaque agent de `.claude/agents/` ; le paramètre `model` à l'appel d'un agent pour une tâche précise ; `/model` pour la session principale.

---

## Déclencher un cycle

Le processus est outillé. Dans Claude Code :

```
/feature <slug>       ouvre un chantier de fonctionnalité
/bugfix <slug>        ouvre un chantier de correction
/refactor <slug>      ouvre un chantier de refactoring
/optimize <slug>      ouvre un chantier d'optimisation
/hotfix <slug>        ouvre un correctif d'urgence + son chantier de suivi
/retouche <slug>      petit changement sans règle métier, PR directe
```

Un programme n'a pas de commande : on copie `docs/chantiers/_TEMPLATE/` dans `docs/chantiers/<programme>/`, on y ajoute `feuille-de-route.md` et, pour une refonte, `inventaire/` — voir [`programme.md`](programme.md).

La commande crée le dossier du chantier, lance la phase 1, et t'accompagne jusqu'au plan de lots. Si tu travailles sans Claude Code, copie `docs/chantiers/_TEMPLATE/` à la main — le processus est le même.

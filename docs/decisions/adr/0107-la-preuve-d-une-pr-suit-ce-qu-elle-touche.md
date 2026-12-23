# ADR-0107 : La preuve d'une PR suit ce qu'elle touche ; la CI complète tourne une fois par train, avant `Staging`
<!-- index
titre: CI par niveau, complète par train
statut: Accepté
problematique: Une CI complète par PR fait jouer la suite entière à chaque fusion (17 PR le 2026-10-19). `bin/ci-quiet` choisit le niveau d'après le diff (doc, pr, train), ne rejoue pas un code déjà vert, et la suite complète ne tourne plus qu'une fois sur `Develop`, avant chaque promotion vers `Staging`.
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-10-20 |
| **Chantier** | [`docs/chantiers/ci-par-train`](https://github.com/Lnclassapp/App.Lnclassapp/blob/911068d7ed244cc321fe5602d0b809341a70ff6f/docs/chantiers/ci-par-train/memo.md) |
| **Remplace** | la règle « une CI complète par PR » (`docs/workflows/README.md` §5.3, chantier `ci-perf-a-la-demande`) |
| **Remplacé par** | — |
| **Amendé** | 2026-11-04 : la suite unitaire en deux parts sur GitHub, couverture fusionnée (§8, chantier `ci-unit-en-parts`) · 2026-11-05 : trois parts unitaires (§9, chantier `ci-train-rapide`) · 2026-11-10 : les tests système du niveau pr par la carte de ce qu'ils exécutent ([ADR-0127](./0127-carte-des-tests-systeme.md)) |

---

## 1. Contexte et problématique

La CI GitHub est coupée (ADR-0069) : la preuve de chaque PR est un `bin/ci-quiet` local, en entier, sur le head final. Le 2026-10-19, 17 PR ont été fusionnées sur `Develop`, soit au moins 17 suites complètes (10 min 17 s pour celle de la PR #262, plus longtemps sur un poste 4 cœurs chargé). Une PR qui ne touche que de la documentation payait le même prix qu'une migration. Le porteur demande de réduire drastiquement le nombre de suites complètes.

## 2. Moteurs de décision

1. Ne prouver dans une PR que ce qu'elle peut casser, et le prouver vite.
2. Ne jamais rejouer un code déjà vert.
3. Aucun code non prouvé par la suite complète n'arrive sur `Staging`, donc en production.
4. Appliqué par l'outil : l'agent lance `bin/ci-quiet` comme avant, l'outil choisit.
5. **Aucune preuve, aucun test, aucune tâche de CI ne dépasse 5 minutes**, la suite complète comprise (décision du porteur, 2026-10-20).

## 3. Options envisagées

| Option | Pourquoi elle tenait la route | Pourquoi elle a été écartée |
|---|---|---|
| A — Garder une CI complète par PR | La régression est vue avant la fusion | 17 suites par jour |
| B — Niveau doc et verdict réutilisé seulement | Sans risque | Les PR de code, la majorité, paient toujours la suite entière |
| C — **Trois niveaux, verdict réutilisé, suite complète par train** ✅ | Une suite par promotion ; les PR prouvent leur périmètre en minutes | Une régression hors périmètre reste sur `Develop` jusqu'au train |

## 4. Décision

> **`bin/ci-quiet` choisit le niveau de preuve d'après les fichiers changés depuis `origin/Develop`. Un code (arbre sans son Markdown) déjà vert à ce niveau ou au-dessus ne se rejoue pas. La suite complète ne tourne qu'au niveau train : sur `Develop`, avant chaque promotion vers `Staging`.**

| Niveau | Quand | Ce qui tourne |
|---|---|---|
| **doc** | Seulement du Markdown hors du code (`docs/`, `.claude/`, la racine) | Les gardes du groupe `lint` |
| **pr** | Tout autre changement sur une branche de chantier | Les gardes, Rubocop sur les fichiers changés (tout l'arbre si `.rubocop.yml` ou `Gemfile.lock` change), le groupe `security`, les tests unitaires du périmètre, `bin/system-changed` ; sans installation ni seuil de couverture. **Moins de 5 minutes.** |
| **train** | `Develop`, `Staging`, `main`, `--full`, ou un changement des dépendances ou du socle de test (`test_helper.rb`, `application_system_test_case.rb`) | Tout `bin/ci`, couverture à 100 % |

Le périmètre d'une PR (`script/ci/scope.rb`) comprend les tests modifiés, le miroir de chaque fichier Ruby (la correspondance du pre-commit), et tout test qui nomme ce qui a changé : la constante d'un fichier Ruby, les méthodes d'une aide de `test/support/`, le jeu d'une fixture (`users(:`), le nom de tout autre fichier ou l'un de ses dossiers (`docs/contenus/lecons-traitees`).

**La promotion.** La PR `Develop → Staging` est prouvée par la CI GitHub (variable `CI_ENABLED`, réactivée le 2026-10-20), qui ne tourne plus que sur les PR vers `Staging` et `main`. La suite y est découpée en tâches parallèles de **5 minutes au plus** (`timeout-minutes: 5`, garde `test/guards/ci_plan_test.rb`) : `unit` en cinq parts (la suite unitaire en deux parts, dont la tâche `coverage` fusionne les couvertures pour vérifier le seuil sur la suite entière ; lint, sécurité, seeds et assets ; la perf des imports en deux parts — amendement du 2026-11-04) et `system` en six parts équilibrées (≈ 167 s de tests enregistrés chacune). Sans `ci` vert, elle ne fusionne pas. `bin/ci-quiet --full` reste possible en local, mais il n'est plus la preuve d'une promotion : sur un poste 4 cœurs, il dure 10 à 25 minutes. Un train rouge ne se rejoue pas en entier : on rejoue les seuls tests en échec sur chaque fusion du train (`git log --first-parent --merges`) jusqu'à trouver la PR fautive, qui est corrigée par une nouvelle PR.

## 5. Conséquences

### 🟢 Positives

- Sur les 28 dernières PR fusionnées (rejouées par `script/ci/scope.rb`) : 1 au niveau doc, 25 au niveau pr, 2 en train (dépendances, socle des tests système). Une suite complète par promotion au lieu d'une par PR.
- Une PR de documentation se prouve en quelques secondes.
- Une fusion de `Develop` qui n'apporte que du Markdown, ou une phrase corrigée après revue, ne rejoue rien.

### 🔴 Coûts consentis

- **Une régression hors du périmètre ou une couverture tombée sous 100 % se découvre au train**, pas à la PR. Elle peut rester quelques heures sur `Develop`, jamais atteindre `Staging`.
- Le verdict gardé est local (`tmp/ci-verdicts/`) : il ne vaut que sur la machine qui l'a produit. La preuve qui compte reste la ligne écrite dans la PR.
- Une aide de test partagée (fabriques) sélectionne une grande partie des tests unitaires : la suite système, les seeds, la perf et le budget des assets restent au train.
- Le train joue sur GitHub en tâches parallèles : le dépôt est public, les minutes sont gratuites. Si GitHub n'attribue plus de runner (constat du 2026-10-04, ADR-0069), la promotion attend : la suite locale ne tient pas en 5 minutes.
- Les contrôles de clé étrangère d'un `COPY` en masse gardent le plan choisi quand la table parente était vide : sur une base neuve (GitHub), un parcours complet par ligne, coût quadratique (10 000 exercices au-delà de 5 min). `ContentTreeWriter` coupe les parcours séquentiels le temps du lot (constat du 2026-10-20, PR #271).
- Une part qui grossit au-delà de 5 minutes rend la CI rouge : il faut alors ajouter une part (`SYSTEM_PARTS`, `UNIT_PARTS`) ou alléger les tests, jamais relever le plafond sans décision du porteur.
- Les niveaux doc et pr ne jouent pas `bin/setup` : une machine qui n'est pas installée doit lancer `bin/setup` d'abord.

## 6. Notes d'implémentation

- `script/ci/scope.rb` : niveau, périmètre, empreinte, verdicts. Tests : `test/config/ci_scope_test.rb`.
- `bin/ci-quiet` : `--plan` affiche le niveau et les commandes sans rien jouer ; `--full` force le train ; `CI_GROUP=…` joue un sous-ensemble, comme avant, sans niveau ni verdict.
- Un arbre de travail sale se joue mais ne laisse pas de verdict.
- `script/ci/test_timings.yml`, réenregistré à chaque promotion, n'est pas un changement de CI.

## 7. Comment vérifier que la décision est respectée

`bin/ci-quiet --plan` sur la branche dit ce qu'elle doit. Chaque PR porte une ligne `Preuve : bin/ci-quiet niveau … vert sur <sha>`, et chaque PR vers `Staging` une ligne de niveau **train**.

## 8. Amendement du 2026-11-04 — la suite unitaire passe en parts

La tâche `unit unit` a dépassé 5 minutes trois fois le 2026-11-04 (316 s et 317 s, coupée par `timeout-minutes: 5`) et a bloqué le train #476. Décision du porteur, sans relever le plafond : la suite unitaire tourne sur GitHub en deux parts, et la tâche `coverage` fusionne leurs couvertures pour vérifier le seuil de 100 % / 100 % sur la suite entière (détail : [ADR-0064 §8](./0064-ci-parallele-par-groupes-de-bin-ci.md#8-amendement-du-2026-11-04--la-suite-unitaire-en-parts-la-couverture-fusionnée)). Quand une part approche à son tour 5 minutes, on relève `UNIT_PARTS` (garde, tirage de `plan`, appel de `script/ci/coverage_collate`).

## 9. Amendement du 2026-11-05 — un train plus court

Chantier [`ci-train-rapide`](../../chantiers/ci-train-rapide/memo.md), ouverture validée par le porteur.

**Constat.** Un train dure 293 s d'horloge (médiane de 3 runs) : la part `unit:1/2` (226 s) puis `coverage` font le chemin critique.

**Décision.** La suite unitaire tourne en **trois parts** sur GitHub (`UNIT_PARTS = 3`) ; `coverage` fusionne trois résultats, avec le même seuil sur la suite entière. Le plafond de 5 minutes ne change pas.


## 10. Amendement du 2026-12-14 — un train allégé

Décision du porteur, après l'audit des 21 passages rouges du train du 3 au 10 décembre 2026 (environ 45 minutes facturées par passage).

- **La perf des imports quitte le train.** Elle n'avait jamais échoué (une seule coupure à 5 minutes). Elle tourne chaque lundi à 6 h sur la tête de `Develop` (`.github/workflows/perf-import.yml`, deux parts) et à la demande. Un rouge se corrige par une PR vers `Develop` avant le train suivant.
- **La tâche `lecons` ne tourne que si la PR change des leçons v3 ou touche aux écrans** (sortie `screens` de `plan`, vraie aussi quand le diff est illisible). Elle n'avait échoué dans aucun des 21 passages rouges, et `valider.rb` contrôle chaque leçon dans le dépôt des contenus. Sautée, elle ne retient pas le verdict.
- **Plus de tirage d'une PR sur cinq ni de preuve de session cloud** dans `ci.yml` : aucune PR vers `Develop` n'atteint `plan` depuis cet ADR. `CI_DRAW_SALT` et `LOCAL_PROOF` ne servent plus.
- La couverture des fichiers touchés devient bloquante au niveau `pr` après confirmation sur la suite unitaire entière : [ADR-0137 §8](0137-couverture-des-fichiers-touches-au-niveau-pr.md#8-amendement-du-2026-12-14--un-écart-confirmé-bloque).

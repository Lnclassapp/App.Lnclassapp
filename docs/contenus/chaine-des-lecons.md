# Chaîne des leçons : ce que les lots ont appris sur l'application

> Repris des journaux des 38 chantiers de rédaction de leçons, retirés de `docs/chantiers/` le 2026-12-15. Leurs choix pédagogiques sont dans le dépôt de contenus, `decisions-pedagogiques/` ; ici ne restent que les pièges de l'application (import, contrôle, rendu, CI). Dossiers d'origine : commit `911068d7`.

## `calcul-litteral-comme-thales`


- Les vérifications de calcul sont faites par un script sympy hors dépôt : 346 contrôles, 0 erreur restante.

## `contenus-1ere-a-svt`

- Le conteneur n'a que Ruby 3.3 ; `valider.rb` exige 3.4 (`it`) : installer 3.4.9 avec `rbenv install 3.4.9` (≈ 5 min), puis `LANG=C.UTF-8` (sinon `JSON.parse` échoue sur l'encodage).
- Rails ne démarre pas sans bundle : le contrôle d'entraînement (`NotionPractice.errors_for`) est joué en Ruby pur avec `activesupport` seul et les fichiers de `app/domain/entities` chargés dans l'ordre (`statement_blocks`, `content_node`, `notion_practice`).
- Les questions `fill_blank` à plusieurs cases et les indices ne sont acceptés que dans « Je m'entraîne » (`practice`), pas dans les exercices ni les problèmes.
- Aucune sorte ne dessine un caryotype, une coupe d'ovaire, un échiquier en tableau ni une courbe de température (valeurs décimales proches) ; la `plate` `female_reproductive_system` et la `plate` appareil digestif servent pour L4, L5 et L9.

## `contenus-1ere-francais`

- Un `fill_blank` accepte 5 réponses au plus ; `hint` et cases multiples n'existent que dans `practice`.
- `valider.rb` ne contrôle pas `practice` : `practice_check.rb` (règles du test 3e, par `bin/rails runner`) a été joué sur les 40 fichiers.

## `contenus-1ere-mathematiques-cd`

- `fill_blank` accepte 5 réponses au plus ; `hint` et `blank` ne sont permis que dans `practice`.
- Un script de contrôle de `practice` (`controle-entrainement.rb`) évite de découvrir les refus à l'import.

## `contenus-1ere-svt-cd`

- Le contrôle d'entraînement (`NotionPractice.errors_for`, au moins une question à plusieurs cases et un indice, une rédigée au plus, aucune question recopiée de l'exercice noté) n'a pas de test pour la 1ère : il a été joué par un script local (`bin/rails runner`).
- Le nom d'un fichier suit l'intitulé de la progression sans accents : « La gamétogénèse » (D3) donne le même nom que le v1 « La gamétogenèse », remplacé.
- Les planches `soil_profile` et `root_hairs` couvrent le sol ; `map africa` et `map world` ne montrent pas de coupe ni de dorsale.

## `contenus-3e-autres-matieres`


- …

## `contenus-3e-edhc`

- La matière EDHC n'existe pas dans `db/seeds/catalog.rb` : le challenger a dû la créer à la main pour importer. Elle doit exister en production avant l'import (sinon `unknown_material`).

## `contenus-3e-francais`


- Le schéma v3 refuse avant l'adaptateur : points hors 0,5-20 ou 1,25, tolérance négative, unité > 10, critères > 8 rendent `schema` (pas `question_structure`) ; une clé inconnue est notée à la clé (`questions[0].criterias`). Une `written`/`notebook` sans explication rend `blank` ET `question_structure` à `explanation`. `script/` n'entre pas dans la couverture SimpleCov du projet : mesurée à part (module `Coverage`, 1 processus).

## `contenus-3e-histoire-geographie`


- `Coverage` ne garde que la dernière charge d'un fichier : un test qui recharge un fichier avec `load` détruit sa couverture.

## `contenus-3e-physique-chimie`


- `required_errors` appelle `<sorte>_errors` même quand `params_errors` a déjà refusé la taille d'une liste : chaque validateur de sorte doit borner lui-même sa boucle.
- `plate.js` numérote les étiquettes dans l'ordre du tableau `labels`, pas des parties.
- Une partie de planche peut avoir plusieurs formes (`water` de l'eudiomètre) : un test d'ancrage accepte n'importe laquelle.
- La page de révision n'affiche que les figures que ses sections citent : le nombre de figures affichées n'est pas celui du fichier.

## `contenus-3e-svt`


- `valider.rb` charge le domaine hors Zeitwerk : une constante lue au chargement (l'enum des planches) impose un `require_relative` explicite.
- Le contrôleur de figures attend désormais `create` (asynchrone depuis la vague 2) : un module synchrone comme `plate.js` marche tel quel.

## `contenus-tle-francais`

- Dans un exercice noté, le schéma refuse `hint` et les cases multiples (`blank`) : ils n'existent que dans `practice`.
- `valider.rb` ne contrôle pas `practice` ; le contrôle de l'entraînement (règles du test 3e) a été joué à part avec `NotionPractice.errors_for`, par `bin/rails runner`.

## `contenus-tle-mathematiques-a`

- Aucun test ne lit les leçons v1 de `tle-a1/` ni `tle-a2/` : leur remplacement ne touche pas la CI.
- Le nom de fichier de « Systèmes d'équations linéaires dans ℝ × ℝ » est `systemes-d-equations-lineaires-dans.json` (ℝ n'est pas alphanumérique, comme ℤ en T1).

## `contenus-tle-mathematiques-cd`

- Deux tests lisaient les leçons v1 de `docs/contenus/lecons-traitees/tle-d/` (`ContentTreeWriterCharacterizationTest`, `RichTextSanitizerTest`) : remplacer `mathematiques/limites-et-continuite.json` par sa version v3 les a cassés. Les 4 fichiers v1 qu'ils lisent sont figés dans `test/fixtures/files/lecons_v1/tle-d/`, pour que les vagues suivantes (Physique-Chimie, SVT de Tle D) ne les cassent plus.

- `valider.rb` normalise déjà « −4 » et « -4 » : les donner tous deux est refusé (`duplicate_accepted`).
- `script/contenus/valider.rb` ne contrôle pas `practice` : les règles de « Je m'entraîne » sont dans `Entities::Catalog::NotionPractice` et le test d'intégration des mathématiques de 3e.

## `contenus-tle-svt-a`

- `timeline` est bornée à −3000..2100 : aucune frise des temps géologiques ni de la préhistoire.
- `unit` ne dépasse pas 10 caractères (« milliards d'années » refusé).
- `duplicate_accepted` ignore aussi la casse (« A » et « a » sont un doublon).
- Un `matching` dont la colonne de gauche porte des formules de génotypes proches est refusé (`duplicate_left`, `duplicate_match`) : écrire les côtés en mots.
- `valider.rb` ne contrôle pas `practice` ; le contrôle de l'entraînement (règles du test 3e) a été joué à part avec `NotionPractice.errors_for`, par `bin/rails runner`.

## `contenus-tle-svt-cd`

- `valider.rb` refuse « u.a. » dans `unit` (`unit_invalid`) : écrire « ua » ou rien.
- `duplicate_accepted` compare les variantes acceptées sans accents : « ovocyte » et « ovocyté » sont un doublon.
- `hint` et `blank` ne sont admis que dans `practice`.
- Deux tests lisent des leçons v1 de `tle-d/` (`content_tree_writer_characterization_test`, `rich_text_sanitizer_test`) : remplacer une leçon v1 les casse. La version d'avant de « Le devenir des cellules sexuelles » est gardée en fixture, dans `test/fixtures/files/lecons_v1/` (dossier créé par la vague T3, #415, qui fige les v1 de Tle D).
- Une `stat_chart` ne porte qu'une série et des valeurs de 0 à 1 000 000 ; un `diagram` en arbre n'a qu'un parent par nœud (pas d'arbre généalogique).

## `lecons-1ere-2nde-debut`

- `valider.rb` ne valide toujours pas `subjects` (dette déjà notée en Tle C) ; le script hors dépôt le relance avec chaque sujet à la place des 4 problèmes.
- Les fichiers `sujets-manquants` de 1ère avaient un seul `exercise` par notion plus un `practice` de 3 ou 4 questions : `base-de-lecons` comptait le `practice` comme 2e exercice.
- `standard_activity_test.rb` charge les 27 premières leçons du manifeste : avec les 21 couples de 1ère revenus en tête, ce sont de nouveau « la 1ère et la 3ème » de son commentaire. Empreinte `be0ef46649` → `3dc776ea12`, mise à jour sciemment.

## `lecons-3eme-comme-thales`

- `script/contenus/valider.rb` ne valide pas `subjects`. Seul l'import les contrôle : `SUBJECT_TITLE_MAX` 200, `NOTIONS_MAX` 600, `HINT_MAX` 400, 10 sujets et 10 exercices par sujet au plus.
- Une figure `geometry` affiche ses longueurs calculées. Une dimension littérale (« x + 5 ») va donc dans l'énoncé, jamais sur la figure.
- `bin/rails test` sur un seul fichier échoue sur la couverture SimpleCov : il faut `COVERAGE=0`. Le test de rendu demande des assets construits (`yarn build && yarn build:css`).
- La leçon la plus longue du dépôt (`longue` de `db/seeds/standard/jeu.yml`) est maintenant `3eme/edhc/le-scrutin-electoral.json` (278 740 octets). L'empreinte de `standard_activity_test.rb` passe de `41688b73c9` à `f1defa0fb0`, car les leçons de 3ème du jeu standard ont plus d'exercices.

## `lecons-4eme`

- `valider.rb` ne contrôle toujours pas `subjects` : un script hors dépôt le relance avec chaque sujet à la place des 4 problèmes.
- `valider.rb` refuse la clé `blank` sur un `select` d'exercice (« clé inconnue ») alors que des leçons de 3ème en ont ; les rédacteurs écrivent des `select` à un seul trou.
- La 4ème n'avait aucune leçon : ni Develop ni le jeu standard ne la chargeaient. Le chargement de Develop prend tout `lecons-traitees/*/*/*.json` v3 ; le jeu standard exige qu'un couple v3 soit dans son manifeste.

## `lecons-5eme`

- Develop charge tous les dossiers de `lecons-traitees/` ; `V3ProgrammeLevels` liste déjà `5eme` pour Staging.
- Le jeu standard exige une entrée `lecons` par couple niveau-matière qui a du v3 (`StandardTestSet#forgotten_couples`) : sans elle, `standard_manifest_test.rb` échoue.

## `lecons-tle-a1-comme-thales`

- Rien de neuf : `valider.rb` ne contrôle toujours pas les `subjects`.

## `lecons-tle-a2-comme-thales`

- Rien de neuf : `valider.rb` ne contrôle toujours pas les `subjects`.

## `lecons-tle-c-comme-thales`

- `script/contenus/valider.rb` ne valide toujours pas `subjects` ; le script hors dépôt le relance avec chaque sujet à la place des 4 problèmes (dette déjà notée par le chantier de 3ème).
- Le jeu standard nomme 5 leçons de Tle C, mais `standard_activity_test.rb` ne charge que 27 leçons (1ère et 3ème) : son empreinte reste `f1defa0fb0`. La plus longue leçon de Tle C fait 266 452 octets (Les alcools) : la clé `longue` de `db/seeds/standard/jeu.yml` reste `3eme/edhc/le-scrutin-electoral.json` (278 740 octets).
- Le contrôle de rang du script ne voit pas « la première », « les deux premières », « le second » : les relecteurs en ont réécrit plus de 150 dans les 45 leçons. Une relecture indépendante trouve aussi ce que l'extrait mot pour mot ne juge pas : fill_blank à plusieurs réponses, appariements à deux lectures, affirmation prêtée à un texte qui ne la contient pas.

## `lecons-tle-comme-thales`

- Rien de neuf : `valider.rb` ne contrôle toujours pas les `subjects`.

## `lecons-tle-d-comme-thales`

- Rien de neuf : `valider.rb` ne contrôle toujours pas les `subjects` (dette notée en 3ème et en Tle C).

## `refonte-contenus-maths`


- …

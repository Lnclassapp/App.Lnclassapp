---
name: lecon
description: Rédige une leçon Lnclass au format lnclass.course-tree v3, de bout en bout — source validée, rédacteur, relecteur indépendant, validateur pédagogique, puis valider.rb — et ouvre la PR de contenus. Utilise-la quand l'utilisateur tape /lecon, demande d'écrire, refaire ou corriger une leçon, une fiche de révision ou les exercices d'une leçon.
---

# Rédiger une leçon

Décision : ADR-0134 (chantier `contenus-depot-dedie`). Les règles de rédaction ne sont **pas** ici : elles vivent dans `prompt-redaction.md` (source unique). Cette skill ne fait que jouer le circuit.

Argument : `<niveau> <matière> <intitulé exact de la progression>` (ex. `3ème Mathématiques Théorème de Thalès`), ou le chemin d'une leçon à corriger. S'il manque l'un des trois, déduis-le de la progression ; sinon arrête-toi et nomme ce qui manque.

## 0. Où écrire

| Dépôt de travail | Leçons | Prompts |
|---|---|---|
| `Lnclassapp/App.Lnclassapp-contenus` (l'ajouter à la session avec `add_repo` s'il manque) | `lecons/<niveau-série>/<matière>/` | `prompts/` |

**Jamais** de leçon écrite dans `docs/contenus/lecons-traitees/` de l'application : ce dossier n'est pas suivi par Git, il est téléchargé à la version de `docs/contenus/VERSION` et `--telecharger` y écrase tout changement (ADR-0134 §8). Le contrôle `script/contenus/valider.rb` se lance **toujours depuis l'application** (il lit les règles du domaine).

Branche : `contenus/<slug-de-la-leçon>` depuis `main` du dépôt de contenus. Une branche vit moins d'un jour.

## 0 bis. La source d'abord

Lis `CONTEXT.md` du dépôt de contenus : la chaîne documents → notre source → validation → leçon, une étape par dossier de `etapes/`, et l'étape où commencer selon la demande. Chaque étape a son contrat (`CONTEXT.md`) ; charge seulement ce qu'il nomme.

- **Classe ouverte** (`etapes/03-validation/references/<matière>-<niveau-série>.md` existe) : pas de leçon sans source validée. S'il n'y en a pas, joue les étapes 01 à 03 : un rédacteur (`model: sonnet`) écrit la source, puis l'agent `validateur-pedagogique` la valide.
- **Autre classe** : la source est facultative, la suite ne change pas.

Les documents de départ (manuels) ne vont jamais dans le dépôt de contenus, qui est public.

## 1. Rédacteur

Sous-agent (`model: sonnet`), avec `prompt-redaction.md` en entier, la source validée s'il y en a une, et le bloc **ENTRÉE** rempli. Pour plusieurs leçons d'un même niveau et d'une même matière : `prompt-redaction-lot.md`. Il produit **un seul fichier** JSON v3, nommé comme ses voisins (`NN-intitule-en-kebab.json`).

Puis, toi : `ruby <app>/script/contenus/valider.rb <fichier>`. Un ✗ → le rédacteur corrige, on relance. On ne passe pas à 2 avec une erreur.

## 2. Relecteur indépendant

Un **autre** sous-agent que le rédacteur (contexte neuf, `model: opus`), qui ne réécrit pas : il refait chaque calcul, vérifie que chaque correction suit la méthode en étapes avec les mêmes mots, que l'exemple corrigé applique l'étape *n* à l'étape *n*, qu'aucune question ne dépend d'un élément absent, que la leçon dit la même chose que sa source, et que rien n'est commun avec les documents de départ. Il rend la liste des défauts avec leur chemin JSON (`courses[0].notions[1].exercise[0].questions[3]`). Le rédacteur corrige ; `valider.rb` est relancé. Un seul tour ; ce qui reste va au bilan.

## 3. Validateur pédagogique

L'agent `validateur-pedagogique` (`.claude/agents/validateur-pedagogique.md`) : conformité au programme ivoirien (DPFC), niveau de langue, exactitude des faits. S'il n'existe pas encore dans le dépôt, saute l'étape, écris-le au bilan et dans la PR (« validation pédagogique : agent absent, à refaire »). Si la leçon a une source validée, il ne reçoit que les points soulevés par le relecteur. Ses défauts bloquants sont corrigés, puis `valider.rb` est relancé.

## 4. Contrôle final et aperçu

```bash
ruby script/contenus/valider.rb <fichier>          # depuis l'application : ✓ obligatoire
ruby script/verifier_sources.rb <fichier>          # depuis le dépôt de contenus : ✓ obligatoire
```

L'aperçu se fait sur la PR de montée de version (rendu de la CI à 390 px et sur ordinateur) ; `bin/apercu-lecon` ne lit que le dossier téléchargé.

## 5. PR

- Une PR par lot de leçons d'un même niveau et d'une même matière ; titre `contenus(<niveau> <matière>): <intitulés>`.
- Corps : fichiers, verdict `valider.rb` (✓ par fichier, avertissements restants), défauts de relecture restants, verdict du validateur pédagogique, points à faire vérifier par un enseignant de la matière.
- PR de contenus vers `main` ; l'entrée dans l'application passe ensuite par `ruby script/contenus/synchroniser.rb <clone>`, dans une PR applicative qui ne change que `docs/contenus/VERSION`.
- Tu ne fusionnes pas. Tu surveilles la PR et tu ne finis pas sur une question (`docs/workflows/contrat-de-session.md`).

## 6. De bout en bout : jusqu'en production

La PR fusionnée et la leçon sur `main`, la leçon complète (fiche de révision, notions, exercices) entre en production ainsi, sans doublon de skill :

1. `/publier-prod` prépare `a-creer/` et `RAPPORT.md` (création seule).
2. `/prod-agent importer prod` importe ces fichiers par l'écran Imports, puis `/prod-agent publier prod` les publie. Un texte à corriger ensuite : `/prod-agent corriger prod`.
3. Une correction du fichier source (`/lecon <chemin>`) d'une leçon **déjà en production** est un écrasement : accord écrit du porteur (voir `/prod-agent` §4).

Essai avant la prod : `/prod-agent importer develop` avec le même fichier.

## Bilan (une ligne par leçon)

`<fichier> · valider.rb ✓ · relecture : N défauts corrigés, M restants · validateur : ✓ / défauts / absent`

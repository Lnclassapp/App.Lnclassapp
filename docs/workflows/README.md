# Le workflow Lnclass

> **C'est le seul processus de développement valide** : trois étapes, une fiche d'une page, une PR, une livraison. Décision : [ADR-0159](../decisions/adr/0159-trois-etapes-et-une-fiche.md).

```
1. CADRER  ──►  2. CODER  ──►  3. LIVRER
   la fiche        la PR           la production
```

| Étape | Ce qu'on fait | Terminé quand |
|---|---|---|
| **1. Cadrer** | La fiche : problème, critères d'acceptation, hors périmètre, risque | le porteur a dit oui |
| **2. Coder** | Les tests des critères, le code, les captures, une PR de moins d'un jour | la PR est fusionnée avec le statut `pr` vert |
| **3. Livrer** | La suite complète, la vérification de develop.lnclass.com, la production | la production tourne |

## Le poids dépend du risque

| Poids | Quand | Ce qu'on écrit |
|---|---|---|
| **Retouche** | texte, style, icône : [`retouche.md`](retouche.md) | rien, une PR directe |
| **Normal** | tout le reste | la fiche |
| **Risqué** | droits d'accès, données personnelles, paiement, téléversement, migration destructrice | la fiche, un [ADR](../decisions/adr/TEMPLATE.md) court et une revue `security-reviewer` |

Dans le doute entre deux poids, on prend le plus lourd.

---

## 1. Cadrer

`docs/chantiers/<slug>/fiche.md`, copié du [modèle](../chantiers/_TEMPLATE/fiche.md). C'est le **seul document** d'un chantier : ni memo, ni PRD, ni plan, ni journal, ni état.

1. Lire le code existant avant de poser une question : ce qu'il dit ne se demande pas.
2. Écrire la fiche. Chercher les oublis : parent, direction, équipe ; élève de plusieurs classes ; enseignant de plusieurs écoles ; zéro, un ou mille éléments.
3. Montrer la fiche au porteur, avec toutes les questions en une seule fois.

**Le oui.** Une demande qui contient déjà l'ordre de faire (« ajoute… », « lance… ») vaut oui pour un chantier normal. Un chantier risqué attend toujours un oui sur sa fiche.

**ADR et UDR.** Une décision s'écrit à part seulement si elle s'impose **au-delà du chantier** : un ADR pour la technique, une UDR pour une règle d'interface valable sur plusieurs écrans. Une règle, 100 mots au plus. Modifier une vue ne demande pas d'UDR : on suit celles qui existent, et la fiche décrit l'écran.

## 2. Coder

1. **Le test d'abord**, un par critère d'acceptation, et il doit échouer.
2. **Puis les couches dans l'ordre** : domaine (Ruby pur) → infrastructure → contrôleur → vue. Patrons : [`../blueprints/`](../blueprints/).
3. **En local, les tests des fichiers touchés suffisent**, et `bin/system-changed` si une vue, un contrôleur, du CSS ou du Stimulus bouge. `bin/ci-quiet` est facultatif.
4. **Une PR vers `Develop`**, prête, avec le `Statut` de la fiche passé à `livré`. Écran modifié : captures à 390 px et sur ordinateur, envoyées au porteur, jamais commitées.
5. **Le statut `pr` de GitHub est la preuve.** Rien à coller dans la description.

Un chantier trop gros pour une journée se coupe en PR livrables seules. Plusieurs agents en parallèle : [conventions §6](../guide/conventions.md#6-format-dun-lot).

### Ce qui change selon le type

| Type | Règle propre |
|---|---|
| **Feature** | Un acteur peut faire quelque chose de nouveau. Aucune règle de plus |
| **Bugfix** | Reproduire, trouver la **cause** (fichier, ligne, et pourquoi aucun test ne l'a vue), écrire le test de reproduction rouge, corriger dans la couche de la cause. Des données déjà fausses se réparent, ou la fiche dit pourquoi non |
| **Refactoring** | Comportement strictement identique. Des tests décrivent d'abord l'existant, verts avant et après, jamais modifiés sauf renommage mécanique. Un écran, un droit ou un message change : c'est une feature |
| **Optimisation** | Un chiffre avant, avec son volume de données, et le même après : même machine, trois mesures, la médiane. Un levier à la fois ; un levier sans gain se retire |
| **Hotfix** | La production est cassée maintenant : [`hotfix.md`](hotfix.md) |

Un objectif qui demande plusieurs livraisons dépendantes : [`programme.md`](programme.md).

## 3. Livrer

`promotion.yml` part seul après chaque déploiement vert de `Develop` : suite complète, vérification de develop.lnclass.com, puis `main` avance et la production se déploie. La suite TypeScript y est toujours jouée ; les tests Rails, seulement si le code Rails a changé ([ADR-0160](../decisions/adr/0160-tests-de-chaque-contexte.md)). Un rouge ouvre l'issue « Train rouge » et laisse la production telle quelle ([ADR-0158](../decisions/adr/0158-circuit-pr-production.md)).

> **Aujourd'hui la livraison automatique est suspendue** (`PROMOTION_SUSPENDUE=true`). Jusqu'à sa mise en service ([marche à suivre](../guide/configuration.md#livraison-automatique--promotionyml)), livrer est une PR `Develop → main`, à la demande du porteur, qui la fusionne.

---

## Les interdits

- **Corriger un bug sans test de reproduction** qui a d'abord échoué.
- **Refactoriser et changer le comportement** dans la même PR.
- **Optimiser sans mesure** avant et après.
- **Pousser sur une PR dont on n'est pas l'assigné** ([conventions §3](../guide/conventions.md#une-pr-un-pilote)).
- **Fusionner sans statut `pr` vert**, ou aller en production sans la suite complète.

## Quel modèle pour quel rôle

Le plus petit modèle qui fait le travail ; on monte d'un cran dès qu'il faut du jugement ([ADR-0104](../decisions/adr/0104-routage-des-modeles-par-role.md)).

| Rôle | Modèle |
|---|---|
| Session principale : cadrage, décisions, arbitrage | **Opus** |
| Revues : `security-reviewer`, et sur demande `silent-failure-hunter`, `pr-test-analyzer` ; leçons : `validateur-pedagogique` | **Opus** |
| Écrire un lot cadré : `executant-lot` ; fusion de routine : `fusionneur` | **Sonnet** |
| Chercher dans le code : `Explore` ; tâches mécaniques : `chores` | **Haiku** |

## Déclencher

`/feature`, `/bugfix`, `/refactor`, `/optimize`, `/hotfix` ou `/retouche`, suivi d'un `<slug>`. Sans Claude Code : `cp -r docs/chantiers/_TEMPLATE docs/chantiers/<slug>`.

**Chantiers ouverts avant le 2026-12-23** : leurs memo, PRD, plan et journal restent tels quels et ne se réécrivent pas. Leur suite ouvre une fiche.

# ADR-0158 : Une PR prouvée par GitHub, puis une promotion automatique de Develop vers la production, sans Staging
<!-- index
titre: Circuit PR → Develop → production, promotion automatique sans Staging
statut: Accepté
problematique: Le train manuel de 16 h (Develop → Staging → main) retardait chaque livraison et échouait 2 fois par passage ; la preuve d'une PR était une ligne collée que GitHub ne vérifiait pas.
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-14 |
| **Chantier** | `docs/chantiers/deploiement-continu-production` |
| **Remplace** | Le train de l'[ADR-0107](0107-la-preuve-d-une-pr-suit-ce-qu-elle-touche.md) (§ promotion) et l'environnement Staging de l'[ADR-0144](0144-deploiement-continu-hostinger.md) |
| **Remplacé par** | — |

---

## 1. Contexte et problématique

Du 3 au 10 décembre 2026 : 10 trains, 21 passages rouges, environ 46 minutes facturées par passage. Toutes les erreurs trouvées au train avaient échappé à la preuve locale des PR (`bin/ci-quiet`, ligne collée). La PR `Staging → main` rejouait une preuve déjà acquise, et la recette Staging était faite par une session. Le porteur veut la production dès qu'une fonctionnalité est prête (analyse « premiers principes » du 2026-12-14).

## 2. Moteurs de décision

1. Une erreur s'arrête dans la PR qui l'a causée, pas au train.
2. Aucune étape humaine entre la fusion et la production.
3. La suite complète reste la seule barrière avant la production (elle seule a attrapé les erreurs de décembre).
4. Aucune tâche de CI de plus de 5 minutes.

## 3. Options envisagées

| Option | Pourquoi elle tenait la route | Pourquoi elle a été écartée |
|---|---|---|
| A — Garder le train, l'automatiser | Peu de changement | Garde Staging, deux PR et l'attente |
| B — Tests ciblés au déploiement, suite complète la nuit | ≈ 3 500 min/mois de moins | Les erreurs de décembre auraient atteint la production |
| C — **PR prouvée par GitHub, promotion automatique (suite complète + fumée), sans Staging** ✅ | Plus d'humain, erreurs vues dans leur PR | ≈ 2 fois plus de minutes GitHub |

## 4. Décision

> **Une PR vers `Develop` est prouvée par GitHub (`pr.yml`, statut `pr`) au niveau que `bin/ci-quiet` donne au changement. Après chaque déploiement réussi de `Develop`, `promotion.yml` joue la suite complète sur ce commit, une fumée sur develop.lnclass.com, puis avance `main` (avance rapide, jeton de la GitHub App « Lnclass Livraison »), ce qui déploie la production. Une promotion à la fois ; un rouge ouvre l'issue « Train rouge ». La branche et l'environnement Staging sont supprimés. Le hotfix garde son chemin (PR vers `main`, suite complète).**

Décisions du porteur liées (2026-12-14) : le seuil global de couverture devient un rapport (chaque PR couvre ses fichiers, ADR-0137 §8) ; une seule revue IA par PR, au-delà de 150 lignes ou sur les droits ; plus de ligne de preuve collée.

## 5. Conséquences

### 🟢 Positives
- Production le jour même, sans session de train ; 12 étapes ramenées à 5.
- Une PR rouge ne bloque qu'elle-même.

### 🔴 Coûts consentis
- Minutes GitHub : ≈ 11 000 par mois estimées (≈ 65 $), contre ≈ 5 400.
- Plus de répétition sur une copie de la production : la fumée tourne sur develop.lnclass.com, qui peut servir un commit plus récent que le candidat.
- Plus de recette humaine : un défaut visuel que les tests ne voient pas peut atteindre la production.
- Un secret de plus : la clé de l'App, dans l'Environment `promotion`.

## 6. Notes d'implémentation
- `.github/workflows/pr.yml`, `promotion.yml` ; `ci.yml` appelable (`workflow_call`) ; `deploiement.yml` sans Staging ; `script/fumee/verifier` ; `script/ci/tested_tree` accepte la preuve de la promotion.
- Réglages du porteur : Environments `production` et `promotion` (branche), App installée, statut `pr` requis sur `Develop`.
- `PROMOTION_SUSPENDUE=true` (variable du dépôt) suspend les promotions.

## 7. Comment vérifier que la décision est respectée
`test/guards/circuit_workflows_test.rb`, `ci_plan_test.rb`, `deploiement_workflow_test.rb` ; l'onglet Actions montre une « Promotion » par déploiement de `Develop`.

## 8. Amendement du 2026-12-14 — livraison par PR manuelle, promotion suspendue

Décision du porteur, le jour même : pas de GitHub App pour l'instant. Le passage en production est une PR `Develop → main` (le chemin du hotfix) : GitHub y joue la suite complète, le porteur fusionne, la production se déploie avec la preuve de l'arbre. `promotion.yml` reste en place, suspendu par la variable `PROMOTION_SUSPENDUE=true` ; créer l'App et retirer la variable rend la livraison automatique. Ordre de retrait de Staging : la PR `Develop → main` d'abord, puis l'Environment `staging`, la branche `Staging`, enfin le projet `lnclass-staging` du VPS et son adresse Cloudflare.

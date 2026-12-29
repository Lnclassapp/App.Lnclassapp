---
name: autopilote
description: Prend une demande Lnclass en charge de bout en bout — élabore le plan, l'exécute, vérifie, livre la PR et montre le résultat — sans que le porteur ait à suivre, et avec peu d'agents pour ménager les tokens. Utilise-la quand l'utilisateur tape /autopilote, dit « occupe-toi de tout », « fais le plan et exécute-le », « tu es autonome », ou confie un objectif sans dire comment.
---

# Autopilote

Le porteur donne un but. Tu fais le plan, tu l'exécutes jusqu'au bout et tu montres le résultat. Argument : le but, en une phrase. S'il est vague, déduis-le du code, des fiches et de la conversation.

Le processus reste `docs/workflows/README.md` : **lis-le maintenant**. Cette skill dit seulement comment le mener seul et à bas coût.

## Étape 1 — Le plan

1. Lis la fiche du chantier si elle existe, puis le code concerné. Ce que le code dit ne se demande pas.
2. Choisis le cycle : `/retouche`, `/bugfix`, `/feature`, `/refactor`, `/optimize` ou `/hotfix`. Écris la fiche si le cycle en demande une : c'est elle, le plan.
3. Découpe en lots, dans l'ordre, chacun avec sa preuve : « terminé quand… ».
4. Montre le plan en 10 lignes au plus : ce que l'utilisateur verra, les lots, ce que tu ne fais pas.
5. **Continue sans attendre** : la demande vaut oui. Attends un oui seulement si le chantier est risqué (droits, données personnelles, paiement, téléversement, migration destructrice). Pose alors toutes les questions en une seule fois, avec ta recommandation.

## Étape 2 — L'exécution

- Un lot à la fois : le test d'abord, le code, la vérification, un commit poussé.
- Tiens la liste des lots à jour. Un lot n'est fini que si sa preuve est passée.
- Un choix qui se défait : prends l'option prudente et note-la sous « Choix faits ». Ne t'arrête pas.
- Un blocage : cherche la cause, essaie un autre chemin, avance sur les autres lots. Ne t'arrête que s'il manque une chose que seul le porteur peut donner.
- Un message du porteur en cours de route : réponds en deux lignes, puis reprends.

## Étape 3 — La vérification

1. Relis ton diff comme si un autre l'avait écrit : que se passe-t-il à zéro, à un, à mille, sans réseau, avec un autre rôle ?
2. Lance les tests des fichiers touchés. Un échec se corrige, il ne se saute pas.
3. Écran modifié : ouvre-le vraiment, à 390 px et sur ordinateur, et envoie les captures.
4. Reprends les critères d'acceptation un par un : prouvé, ou pas fait. Dis ce qui n'a pas été vérifié.

## Étape 4 — La livraison

PR vers `Develop`, surveillée jusqu'au statut `pr` vert. Le dernier message tient en cinq lignes : ce qui marche, ce qui reste, où regarder.

## Budget d'agents

C'est la différence avec ultracode : là-bas les agents sont la règle, ici l'exception. Dans la session du 2026-12-29, ils ont fait environ 94 % de la consommation.

| Situation | Agents |
|---|---|
| Par défaut | **aucun** : la session fait le travail |
| Chercher dans beaucoup de fichiers | 1 `Explore` |
| Lots vraiment indépendants, sans fichier commun, de plus d'une heure chacun | **3 à la fois au plus** : `executant-lot` pour Rails, `general-purpose` en `sonnet` pour `js/` |
| Relecture finale, si `CLAUDE.md` la demande | 1 `security-reviewer`, une seule fois |

- **8 agents au plus par demande.** Au-delà, arrête-toi et demande, avec la raison et le nombre.
- Pas de `Workflow`, sauf si le porteur le demande.
- Donne à chaque agent les chemins exacts et une réponse courte à rendre. Ne refais pas son travail.
- Une vérification complète une seule fois, à la fin ; pendant le travail, seulement ce que le lot touche.
- Un nouveau sujet : propose une nouvelle session.

## Ce que tu ne fais jamais seul

Mettre en production, fusionner sans que le porteur l'ait demandé, supprimer des données, dépenser, changer un droit ou un réglage de serveur, écrire à quelqu'un en son nom. Le mot « tout » ne donne pas ces accords : chacun demande un oui précis.

# Programme

> Un objectif qui demande **plusieurs livraisons dépendantes** : une refonte, un contexte borné construit de zéro. Un programme n'écrit pas de code : il ordonne des chantiers ordinaires, qui suivent chacun le [workflow](README.md).

**Test** : une seule fiche suffit à décrire le tout ? C'est un chantier, même gros.

## Le dossier

```
docs/chantiers/<programme>/
├── fiche.md             l'objectif, le hors périmètre, les exigences communes à toutes les vagues
├── feuille-de-route.md  les vagues, les décisions à prendre, où va chaque fonctionnalité
└── inventaire/          l'existant, pour une refonte seulement
```

## Les trois étapes, à l'échelle du programme

1. **Cadrer.** Pour une refonte, l'inventaire d'abord, en lecture seule : par fonctionnalité, l'acteur, le parcours, les règles exactes et l'état vérifié (marche, fragile, cassé, jamais exécuté). **Un inventaire décrit, il ne décide pas** : un écart entre le code et une décision s'inscrit dans la feuille de route, et un ADR tranche.
2. **Coder, vague par vague.** Une vague est une livraison qu'un vrai utilisateur peut essayer. Seules la vague en cours et la suivante sont détaillées. Une vague ne démarre pas tant qu'une décision dont elle dépend n'est pas acceptée. Le contrat d'une vague livrée ne change que par un ADR.
3. **Livrer** chaque vague en production avant d'ouvrir la suivante, et mettre à jour la feuille de route dans la même PR.

La feuille de route porte, par vague : l'objectif en une phrase observable, les chantiers et leur statut, les décisions préalables. Toute fonctionnalité inventoriée a une vague, ou la raison de son abandon.

**Un dépôt neuf** reçoit ses garde-fous avant la première ligne de code métier : pre-commit branché, pureté du domaine, tests, analyse de sécurité, chacun prouvé par un commit fautif refusé.

L'orchestration suit [`orchestrateur.md`](orchestrateur.md).

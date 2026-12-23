# Retouche

> Le petit changement **sans règle métier** : pas de fiche, une PR directe. Processus : [`README.md`](README.md).

Branche : `fix/retouche-<slug>` · Trace : la PR elle-même.

## Quand c'est une retouche

**Toutes** ces conditions sont vraies :

| Condition | Passe | Ne passe pas |
|---|---|---|
| Trois fichiers au plus, hors tests | un libellé, un espacement, une icône | un écran nouveau |
| Aucune règle métier ni droit d'accès ne change | aligner un bouton | qui peut voir le bouton |
| Aucun use case, policy, route, migration, port ou téléversement | une classe Tailwind, une clé I18n | un paramètre de contrôleur en plus |
| Aucun motif d'interface nouveau | réutiliser un composant | un nouveau type de carte |

Une seule est fausse, ou devient fausse en route : on ouvre une fiche.

## Les étapes

1. **Coder** : le changement et le test qui couvre le fichier, en un commit. Description de la PR : ce qui change et pourquoi, en une phrase.
2. **Prouver** : statut `pr` vert ; pour une vue, captures à 390 px et sur ordinateur, envoyées au porteur, jamais commitées.
3. **Livrer** : comme tout le reste.

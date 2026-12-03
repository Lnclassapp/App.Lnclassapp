Chantier : `docs/chantiers/<slug>/` · ADR-XXXX-<slug> §… · Lot … du plan.

## Ce que la PR apporte
- …

## Résultat
- …

## Prouvé sur le jeu standard
<!-- Règle de fusion (docs/guide/conventions.md, docs/recette/README.md). Obligatoire quand la PR change du code ;
     une PR de documentation seule peut l'omettre. Jeu : `bin/jeu-standard` ou `bin/tester-pr <PR> --demo`. -->
- Parcours de recette rejoués (docs/recette/, 390 px et ordinateur) :
- Leçons rendues (`bin/preuve-vague <dossier>` ou test d'affichage) :
- Ligne de preuve `bin/ci-quiet` :
<!-- Aucun parcours ? Écris : « aucun : ne touche ni rôle ni écran ». Aucune leçon ? « aucune ». Une vague de leçons
     colle la ligne « Preuve de vague » de `bin/preuve-vague`. -->

## Preuve
- Tests rouges d'abord ; revue (sécurité, pannes silencieuses, tests) ; contradiction empirique par un rôle distinct.

Captures 390 px et ordinateur (envoyées, jamais commitées) : …

<!-- Pour une PR de promotion, renseigner ces champs avec date UTC, responsable et lien de preuve. -->
<!--
recette_staging : …
approbation_promotion : …
verification_production : …
-->

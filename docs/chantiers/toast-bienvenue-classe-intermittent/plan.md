# Plan d'exécution — Le toast « Bienvenue dans ta classe ! » manque parfois

Un seul lot, sans migration ; il touche un fichier partagé (`ApplicationController`), d'où ce plan.

## Lot 0 — Un préchargement ne réécrit pas la session

- **Couche**       : delivery
- **Fichiers**     : `app/controllers/concerns/prefetch_reads_session.rb` (nouveau)
                     `app/controllers/application_controller.rb` *(fichier partagé : une ligne `include`)*
                     `test/integration/identity/prefetch_session_test.rb` (nouveau)
- **Dépend de**    : —
- **Test associé** : `test/integration/identity/prefetch_session_test.rb` (rouge d'abord : « the prefetch wrote the session cookie »)
- **Done quand**   : la copie amplifiée du test réel (journal) passe 20 fois sur 20, au lieu d'échouer 20 fois sur 20 ; `join_test.rb:147` passe 20 fois sur 20, au repos et sous charge

## Contrat d'exécution

1. Test de reproduction au niveau intégration (le plus bas qui voie un cookie de session) ; rouge pour la bonne raison.
2. Correctif dans le contrôleur parent, là où la session est écrite : `request.session_options[:skip]` pour un préchargement.
3. Vert ; suites `test/integration/identity`, `test/controllers/identity`, `test/controllers/classroom/joins_controller_test.rb`, `test/system/classroom/join_test.rb` au vert.
4. Cas symétrique : sans préchargement, le toast s'affiche une fois, puis plus.

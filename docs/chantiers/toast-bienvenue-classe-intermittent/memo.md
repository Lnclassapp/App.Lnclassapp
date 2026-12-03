# Memo — Le toast « Bienvenue dans ta classe ! » manque parfois : un préchargement réécrit la session

| | |
|---|---|
| **Type de cycle** | bugfix |
| **Statut** | preuve |
| **Ouvert le** | 2026-12-03 |
| **Branche** | `claude/zen-thompson-uprnnj` (branche imposée par la session) |
| **Programme** | — |

---

## Symptôme

Train Develop → Staging du 2026-12-03 (PR #760, run 47175147749, tâche `system 2/6`), sans changement de code ; vert au rejeu et en local :

```
Classroom::JoinTest#test_at_390_px,_a_student_without_a_classroom_sees_the_preview_and_one_button,_the_reassurance_in_an_info_tip [test/system/classroom/join_test.rb:162]:
expected to find visible css "#toasts" with text "Bienvenue dans ta classe !" but there were no matches. Also found "", which matched the selector but not all filters.
```

Pour un élève : il rejoint sa classe par le lien, arrive sur l'accueil… sans le toast qui le confirme.

## Ce qui est attendu, et où c'est écrit

`Classroom::JoinsController#create` redirige vers l'accueil avec `notice: t("classroom.joins.create.welcome")` (UDR-0081 §3.4, UDR-0006 : le flash de la requête s'affiche en toast) ; le test `join_test.rb:147` et `joins_controller_test.rb:186` le disent.

## Reproduction

**À la main, dans le navigateur piloté** (copie amplifiée du test, jamais commitée : `zz_amplified_join_toast_test.rb`, décrite au journal) :

1. Élève d'une classe archivée, connecté, à 390 px, sur `/c/<jeton>` d'une classe ouverte.
2. « Rejoindre cette classe », puis le pointeur passe sur le logo (lien vers `/`) pendant que la réponse est attendue — ce que fait le test réel quand la fenêtre reprend 1400 px sous le pointeur immobile.
3. Pour rendre l'ordre certain : le serveur répond au POST en 0,5 s et au préchargement de `/` en 0,8 s ; le fil principal de la page est occupé de 0,35 s à 1,65 s après l'envoi (comme pendant le recalcul de mise en page qui suit le redimensionnement).

Résultat : **le message du symptôme, mot pour mot, 5 fois sur 5** ; sans le survol du logo, vert 3 fois sur 3.

Dans le test réel non amplifié, `log/test.log` montre `GET "/"` (`HomepageController#index`, préchargement) juste après le POST dans 17 passages sur 21.

## Portée

- **Acteurs** : tout acteur dont une redirection porte un flash, pendant qu'un lien est préchargé (souris qui passe sur un lien après le clic, toucher sur mobile). Le toast se perd ; rien d'autre (le flash est la seule donnée de session qui change sur ce chemin).
- **Depuis** : le préchargement au survol de Turbo 8, actif par défaut, et `Authentication#clear_site_cache_after_sign_out` qui lit le flash à chaque requête.
- **Données corrompues** : non. La classe est bien rejointe ; seul le message manque.
- **Multi-appartenance** : sans effet, la cause est dans la session HTTP, pas dans les classes.

## Hors périmètre

- Une redirection intermédiaire réelle (`/` → `/students`) consomme aussi le flash : c'est la règle du flash de Rails avec un filtre qui le lit partout. Non touché (journal, dette).
- `Catalog::CoursesController#prefetch?` et `GrowthArrival#trackable_visit?` détectent déjà le préchargement chacun à leur façon : pas de factorisation ici.
- Le test `join_test.rb` ne change pas : il exerce justement le chemin réel (fenêtre redimensionnée sous le pointeur).

## Questions encore ouvertes

- Voir `journal.md`, `## À trancher`.

## Portes de sortie

- [x] Symptôme et étapes de reproduction écrits dans `memo.md`
- [x] Bug reproduit **à la main** dans l'application avant toute ligne de code (navigateur piloté, ordre forcé)
- [x] Rapport root cause rendu : fichier, ligne, chaîne d'appels, raison du trou de test
- [x] Test de reproduction écrit **avant** le correctif
- [x] Test lancé et **rouge**, pour la bonne raison (message vérifié)
- [x] Correctif appliqué dans la couche de la **cause**, pas du symptôme
- [x] Test au vert · suite du contexte borné au vert
- [x] Cas symétrique vérifié : le chemin nominal voisin fonctionne toujours
- [x] Données déjà corrompues : réparées, ou dette explicitement notée au journal (aucune)
- [x] Challenger a rejoué les étapes de reproduction dans l'application
- [x] Commit `fix(<contexte>): …` avec la ligne `Chantier:`
- [x] `journal.md` : cause, trou de test comblé, effets de bord écartés

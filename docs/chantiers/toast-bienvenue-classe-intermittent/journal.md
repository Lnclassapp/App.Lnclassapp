# Journal — Le toast « Bienvenue dans ta classe ! » manque parfois : un préchargement réécrit la session

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-12-03 | Corriger l'application, pas le test | La course existe pour un élève : la souris qui passe sur un lien pendant l'envoi d'un formulaire suffit (préchargement Turbo au survol, ou au toucher). Allonger l'attente du test n'y changerait rien : le toast ne vient jamais | non (voir À trancher) |
| 2026-12-03 | Un préchargement ne réécrit jamais le cookie de session (`request.session_options[:skip] = true`), pour toute l'application | La réponse d'un préchargement porte la session telle qu'elle était à son départ ; arrivée entre une redirection et la requête qui la suit, elle écrase le flash. Ne rien écrire est sans risque : la page préchargée lit la session, et la prochaine vraie requête l'écrit | non (voir À trancher) |
| 2026-12-03 | Pas de désactivation du préchargement (`turbo-prefetch` à `false`) ni du toast | Demandé ; et le préchargement accélère toute la navigation de l'élève | non |

## À trancher

- [ ] 2026-12-03 · toast-bienvenue-classe-intermittent · La règle « un préchargement lit la session, ne l'écrit jamais » mérite-t-elle un ADR (elle vaut pour tous les contrôleurs) ? — appliqué : consignée ici et dans l'en-tête du concern, sans ADR ; autres : ADR court à la fusion ; recommandé : ADR court, la règle est transverse.
- [ ] 2026-12-03 · toast-bienvenue-classe-intermittent · `bin/ci-quiet` rouge sur une seule étape, « Security: Gem audit » : rack 3.2.8 (GHSA-58mf-c3jj-277p haute, CVE-2026-142590, CVE-2026-142594, publiés le 2026-12-03, corrigés en 3.2.9), sans lien avec ce diff, et `Develop` est touché de la même façon. Sécurité : la session s'arrête sur ce point — appliqué : aucune montée de rack dans cette PR, pas de ligne de preuve verte ; autres : montée de rack 3.2.9 dans une PR à part avant celle-ci ; recommandé : PR à part `rack 3.2.9`, puis rejouer `bin/ci-quiet` ici.

## Ce qui a dérapé

- Hypothèses écartées d'abord, sur lecture : auto-fermeture du toast (5 s, le test échoue à 4,7 s), limite de débit du lien (cache vidé à chaque test), fenêtre « Ton premier exercice » (cadre vide sans exercice), clic perdu par l'infobulle (aucun décalage au clic).
- La charge processeur seule (8 processus qui tournent à vide sur 4 cœurs) ne fait pas sortir l'échec en 10 passages : la fenêtre de course dure quelques millisecondes. Il a fallu forcer l'ordre (voir la reproduction).
- Le premier cas symétrique écrit (« une vraie visite de `/` garde le toast ») était faux : une redirection réelle intermédiaire consomme aussi le flash ici (dette ci-dessous). Remplacé par le chemin nominal.

## Ce qu'on a appris sur la codebase

**Rapport de root cause.**

1. **Chaîne** : `join_test.rb:159` clique « Rejoindre cette classe » dans `with_mobile_viewport` → Turbo envoie `POST /c/<jeton>` → le bloc se termine et `ensure` rend 1400 × 1400 à la fenêtre (`test/application_system_test_case.rb:113`) → sous le pointeur immobile arrive le lien du logo (`app/views/classroom/joins/new.html.erb:8`, vers `/`) → Turbo le précharge après 100 ms (`LinkPrefetchObserver`, en-tête `X-Sec-Purpose: prefetch`) → `GET /` part avec le cookie d'avant le POST (sans flash), ou avec le sien (le flash, que la requête consomme) → `HomepageController#index` redirige ; `Authentication#clear_site_cache_after_sign_out` (`app/controllers/concerns/authentication.rb:24`, `after_action` sur toute requête) lit le flash, donc charge la session, et Rails renvoie un cookie de session complet, **sans le flash** dans les deux cas (le CookieStore réécrit toute session chargée) → si cette réponse arrive après le `303` du POST mais avant que le navigateur ne suive la redirection (le fil principal de la page est pris, par le recalcul de mise en page après le redimensionnement ou la charge de la CI), elle remplace le cookie qui portait le flash → `GET /students` part sans flash → `#toasts` vide.
2. **Cause** : `app/controllers/application_controller.rb` (avant ce chantier) laissait toute requête, préchargement compris, réécrire le cookie de session. Un préchargement est une lecture spéculative, faite avec un état de session qui peut être périmé à son arrivée.
3. **Pourquoi rien ne l'a vu** : aucun test n'envoie de préchargement entre une redirection et sa cible ; les tests d'intégration suivent la redirection aussitôt, et dans le navigateur l'ordre fautif ne se produit qu'en quelques millisecondes, sous charge.

En une phrase sans les mots du symptôme : une requête spéculative renvoie au navigateur une session plus ancienne que la dernière écrite, et la remplace.

**Trou de test comblé** : `test/integration/identity/prefetch_session_test.rb` — préchargement de `/` entre le POST et l'accueil : la réponse ne porte pas le cookie de session, l'accueil montre le toast (rouge avant le correctif : « the prefetch wrote the session cookie », puis `#toasts` vide) ; cas symétrique sans préchargement ; un POST qui porte l'en-tête écrit toujours la session.

**Reproduction amplifiée (non commitée)** : `test/system/classroom/zz_amplified_join_toast_test.rb`, copie du test réel où `Classroom::JoinsController#create` attend 0,5 s, `HomepageController#index` attend 0,8 s pour un préchargement, un script occupe le fil principal de 0,35 s à 1,65 s après `turbo:submit-start`, et le pointeur passe sur le logo après le clic.

**Effets de bord écartés** :

- Une page préchargée qui génère un jeton CSRF : il n'est pas gardé, mais la page qui portait le lien a déjà rendu `csrf_meta_tags`, donc la session en a un.
- Une session expirée découverte par un préchargement n'est plus remise à zéro par lui : la prochaine vraie requête le fait.
- GET seulement : un envoi (POST, connexion comprise) qui porterait l'en-tête écrit la session comme les autres, sinon il pourrait taire un `reset_session` (testé : rouge sans la garde).
- Les autres cookies (appareil reconnu, origine, thème) ne changent pas : seul le cookie de session est concerné.

**À retenir** : avec le CookieStore, toute requête qui lit la session (ici : le flash, lu par un `after_action` partout) renvoie un cookie complet ; deux requêtes en vol en même temps se disputent ce cookie, et la dernière réponse gagne.

## Résultats (2026-12-03, 20 passages chacun)

| Vérification | Avant le correctif | Après |
|---|---|---|
| `join_test.rb:147`, machine au repos | 20 verts sur 20 (le préchargement de `/` part dans 17 passages sur 21, la course ne se ferme pas) | 20 verts sur 20 |
| `join_test.rb:147`, 8 processus à vide sur 4 cœurs | 8 verts sur 8 | 20 verts sur 20 |
| Copie amplifiée (ordre forcé, voir plus haut) | **20 rouges sur 20**, le message du symptôme mot pour mot | 20 verts sur 20 |
| Copie amplifiée sans le survol du logo (témoin) | 3 verts sur 3 | — |
| `prefetch_session_test.rb` (préchargement entre le POST et l'accueil) | rouge : « the prefetch wrote the session cookie », puis `#toasts` vide | vert |

Le taux du test réel ne se mesure pas en 20 passages (1 échec connu sur la CI) : la preuve est la copie amplifiée, qui ne force que l'ordre des événements, pas leur nature.

## Dette laissée derrière

| Quoi | Pourquoi reporté | Chantier de suivi |
|---|---|---|
| Une redirection réelle intermédiaire (`/` → accueil) consomme le flash, car `clear_site_cache_after_sign_out` le lit à chaque requête | Comportement voisin, pas la cause de l'échec ; aucun parcours connu n'y passe avec un flash | à ouvrir si un parcours le rencontre |
| Trois détections du préchargement (`PrefetchReadsSession`, `Catalog::CoursesController#prefetch?`, `GrowthArrival#trackable_visit?`) | Factoriser touche deux contextes de plus ; hors du « un bug, un correctif » | retouche possible |

## Clôture

| | |
|---|---|
| **Livré le** | |
| **PR** | |
| **ADR produits** | — |
| **UDR produits** | — |

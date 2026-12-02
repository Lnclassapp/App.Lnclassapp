# Plan d'exécution — Appareil reconnu : le code seul pour se reconnecter

> Le nombre d'agents n'est pas décidé ici : il est **égal au nombre de lots sans dépendance en attente**.
> Format des lots gelé dans [`guide/conventions.md`](../../guide/conventions.md#6-format-dun-lot).

## Graphe

```
Lot 0 — SOCLE : tables, entités, port, repository, contrats des use cases
  ↓
  ├─► Lot A — Retenir, révoquer, purger (domaine + concern)   ┐ en parallèle
  └─► Lot B — Écran reconnu, connexion par code, oublier      ┘
```

Une seule PR (#739) : lots en séquence sur `feature/appareil-reconnu`.

---

## Lot 0 — Socle

- **Couche**       : infrastructure + domaine (contrats)
- **Fichiers**     : `db/migrate/…_create_known_devices.rb` (deux tables, `on_delete: :cascade` vers `users`, index unique `token_digest`, unique `[known_device_id, user_id]`, unique `public_id`)
                     `app/domain/entities/identity/known_device.rb`, `known_device_account.rb`, `masked_contact.rb`
                     `app/domain/ports/identity/known_device_repository.rb`
                     `app/infrastructure/orm/identity/known_device.rb`, `known_device_account.rb`
                     `app/infrastructure/repositories/identity/known_device_repository.rb`
                     `app/controllers/concerns/known_device_cookie.rb` (lire, poser, effacer `device_token` ; ADR §6)
                     `config/routes/identity.rb` (`resources :known_device_accounts, only: :destroy, param: :public_id`)
                     `config/locales/fr.yml` (clés de l'écran reconnu, UDR §3)
- **Dépend de**    : —
- **Test associé** : `test/domain/entities/identity/masked_contact_test.rb` (format `05 84 2• •• 85`, 10 chiffres seuls), `test/infrastructure/repositories/identity/known_device_repository_test.rb` (3 au plus, ordre, 90 jours, cascade)
- **Done quand**   : migration jouée, repository vert, signatures des use cases de A et B écrites en commentaire du port

---

## Lot A — Retenir, révoquer, purger

- **Couche**       : domaine + delivery (concern)
- **Fichiers**     : `app/domain/use_cases/identity/remember_device_account.rb`, `forget_device_account.rb`
                     `app/domain/use_cases/identity/change_own_pin.rb`, `change_own_contact.rb`, `reset_pin_with_code.rb` (révocation)
                     `app/controllers/concerns/authentication.rb` (retenir à l'ouverture de session complète, après second facteur)
                     `app/controllers/identity/second_factors_controller.rb` (retenir après validation)
                     `app/jobs/identity/purge_known_devices_job.rb` + `config/recurring.yml`
- **Dépend de**    : Lot 0
- **Test associé** : tests des use cases ; `test/controllers/identity/sessions_controller_test.rb` (cookie : attributs, pas de numéro, haché en base) ; `test/controllers/identity/second_factors_controller_test.rb` (pas retenu avant le second facteur) ; révocation PIN, numéro, récupération
- **Done quand**   : se connecter pose le cookie et une ligne ; changer son code vide les lignes du compte ; scénarios ADR §7 verts

---

## Lot B — Écran reconnu, connexion par code, oublier

- **Couche**       : domaine + delivery + ui
- **Fichiers**     : `app/domain/use_cases/identity/list_device_accounts.rb`, `authenticate_on_known_device.rb`
                     `app/controllers/identity/sessions_controller.rb` (étape `:known`, `session[device_account]`, `no-store`)
                     `app/controllers/identity/known_device_accounts_controller.rb` (destroy)
                     `app/views/identity/sessions/new.html.erb`, `_known_account.html.erb`
                     `test/system/identity/appareil_reconnu_test.rb`
- **Dépend de**    : Lot 0 (lit le cookie par `KnownDeviceCookie` ; pour les tests, pose la ligne via le repository, pas via A)
- **Test associé** : tests de contrôleur (no-store, pas de numéro en clair, `public_id` d'un autre appareil = code faux, 5 codes faux = verrou, jeton falsifié = écran numéro et cookie effacé) ; test système (retour, changer de compte, oublier) ; captures 390 px et ordinateur
- **Done quand**   : parcours du PRD §3 refait dans l'application, captures envoyées au porteur

---

## Décisions ouvertes

Tranchées par le porteur le 2026-12-02 :

- [x] Rôle équipe : **inclus**, second facteur toujours demandé après le code
- [x] Direction : **incluse**, second facteur toujours demandé après le code
- [x] Retenir : **automatique** à chaque connexion réussie ; « Oublier cet appareil » pour annuler
- [x] Masque : **`05 84 2• •• 85`** (7 chiffres visibles, comme Djamo)
- [x] « Oublier cet appareil » : **le compte affiché seul**
- [x] Entrées : **`/login`, `/student`, `/teacher`**

Exécution : une seule PR vers `Develop` (#739, cadrage compris), lots en séquence sur la même branche : 0 → A → B.

## Vérification de collision

| Fichier | Lot propriétaire |
|---|---|
| `db/migrate/…`, `db/schema.rb` | Lot 0 |
| `config/routes/identity.rb` | Lot 0 |
| `config/locales/fr.yml` | Lot 0 |
| `app/controllers/concerns/known_device_cookie.rb` | Lot 0 |
| `app/controllers/concerns/authentication.rb` | Lot A |
| `app/controllers/identity/second_factors_controller.rb` | Lot A |
| `app/controllers/identity/sessions_controller.rb` | Lot B |
| `app/views/identity/sessions/*` | Lot B |
| `test/controllers/identity/sessions_controller_test.rb` | Lot A (cookie) — Lot B écrit dans `test/controllers/identity/sessions_known_device_test.rb` |

## Portes de sortie

- [ ] Tous les lots sont `Done`
- [ ] Un rôle distinct de l'auteur a **exécuté** le résultat (tests lancés, parcours refait dans l'application)
- [ ] Pureté du domaine, rubocop, tests, parcours système : au vert
- [ ] ADR et UDR à jour et indexés
- [ ] `journal.md` complété
- [ ] Revue `security-reviewer` sur chaque PR (identité, cookie, route)

# Journal — Appareil reconnu : le code seul pour se reconnecter

> Rempli **pendant** le chantier, pas reconstitué à la fin. C'est ici que se capitalise ce qui ne rentre ni dans un ADR ni dans un commit.

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-12-02 | Jeton d'appareil aléatoire, haché en base, comptes retenus côté serveur | Rien d'identifiant dans le navigateur ; révocation par suppression de ligne | ADR-0149 |

## À trancher

> Décisions laissées ouvertes ou tranchées par défaut par un agent, en attente du porteur. Relevées chaque jour à 12 h par la boîte de décisions (`docs/workflows/contrat-de-session.md`). Le porteur coche `[x]` et écrit sa réponse à la suite.
> Format d'une entrée : `- [ ] AAAA-MM-JJ · <slug ou PR> · <question> — appliqué : <option> ; autres : <options> ; recommandé : <option>`.

- [x] 2026-12-02 · #739 · Six décisions de cadrage (rôles, retenue automatique, masque, oubli, entrées) — tranchées par le porteur, détail dans `plan.md` § Décisions ouvertes.
- [ ] 2026-12-02 · Lot 0 · Nom du port : `Ports::Identity::KnownDeviceRepositoryPort` (convention `*_port.rb`) au lieu de `known_device_repository.rb` du plan — appliqué : suffixe `Port` ; autres : nom du plan ; recommandé : suffixe `Port`.
- [ ] 2026-12-02 · Lot 0 · Clés I18n de l'écran reconnu : `config/locales/identity/known_account.fr.yml` (les locales sont par contexte, pas de `fr.yml` unique) — appliqué : nouveau fichier ; recommandé : idem.
- [ ] 2026-12-02 · Lot B · « Direction : second facteur toujours demandé » : le code n'impose le second facteur qu'à l'équipe (`team`) ; la direction (`school_admin`) n'en a pas aujourd'hui, l'écran reconnu ne l'invente pas — appliqué : comportement existant (second facteur après le code pour l'équipe seulement, testé) ; autres : imposer un second facteur à la direction (chantier à part) ; recommandé : appliqué.
- [x] 2026-12-02 · #739 · La direction n'a pas de second facteur : voulu, ADR-0065 (porteur, 2026-09-29) amende ADR-0044, confirmé par ADR-0071 et ADR-0092. L'appareil reconnu ne change rien. Reste à poser : ADR-0065 §5 disait « à revoir dès qu'une direction pourra écrire », et elle écrit désormais (0071, 0077, 0078, 0092) — appliqué : PIN seul conservé ; autres : rouvrir par un vrai /feature direction-second-facteur ; recommandé : garder le PIN seul et écrire la revue en une ligne dans l'amendement d'ADR-0065 §5
- [ ] 2026-12-02 · Lot B · Tokens de l'avatar et des liens : l'UDR dit `bg-primary/10 text-primary`, la codebase n'a que `brand`/`ink`/`mute` — appliqué : `bg-brand-soft text-brand-strong` ; recommandé : idem, corriger l'UDR au prochain amendement.
- [ ] 2026-12-02 · Lot B · « Besoin d'aide ? » reste dans l'en-tête de l'écran (`shared/auth_help`), pas dans la carte ; l'ordre de tabulation de l'UDR §3.4 place ce lien en dernier — appliqué : en-tête existant ; autres : le dupliquer dans la carte ; recommandé : appliqué.
- [ ] 2026-12-02 · Lot B · « Oublier cet appareil » renvoie toujours vers `/login` (même depuis `/student` ou `/teacher`) — appliqué : `/login` ; recommandé : idem.
- [ ] 2026-12-02 · Lot B · Fichiers hors fiche touchés, nécessaires : `student_entries_controller.rb` et sa vue (entrée `/student`), concern `known_device_entry.rb`, `test/support/system_authentication_helper.rb`, `sign_in_test.rb`, `profile_pin_test.rb`, `profile_pins_controller_test.rb` (un navigateur qui s'est déjà connecté ouvre désormais l'écran reconnu, plus l'étape numéro) — appliqué : adaptés au minimum (`?fresh=1`) ; recommandé : idem.

## Retouches

> Les retouches de ce chantier après sa livraison ([`retouche.md`](../../workflows/retouche.md)) : `- AAAA-MM-JJ · #<PR> · <ce qui change>`

- …

## Ce qui a dérapé

Les impasses, les hypothèses fausses, le temps perdu et sa cause. **Cette section est la plus utile du fichier** : c'est la seule trace de ce qu'il ne faut pas refaire.

- …

## Ce qu'on a appris sur la codebase

- ADR-0141 ne pose pas de non-énumération : c'est ADR-0050 (message unique) ; ADR-0148 révèle déjà un numéro inscrit, tout rôle.
- `ChangeOwnPin`, `ChangeOwnContact`, `ResetPinWithCode` renouvellent déjà les sessions : point d'accroche naturel de la révocation.
- La déconnexion pose `Clear-Site-Data: "cache"` sur la page d'arrivée, pas `"cookies"` : le jeton d'appareil y survit.
- Lot A : `start_session(token, remember: true)` est le point unique de rétention (tous les rôles, sauf team non vérifié qui n'a pas d'acteur) ; les renouvellements après changement de PIN ou de numéro passent `remember: false`, sinon la ligne révoquée serait recréée aussitôt.
- Lot A : l'enrôlement TOTP initial d'un compte team (`SecondFactorEnrollmentsController#create`) ouvre aussi une session vérifiée ; il n'est pas dans la fiche du lot et ne retient pas encore l'appareil (retenu à la connexion suivante, après le second facteur).

- Lot B : `KnownDeviceEntry` (concern) porte l'écran reconnu pour `/login`, `/teacher` (hérite) et `/student` ; `/student` poste `session[device_account]` vers `/student`, pour que l'échec reste au « tu ».
- Lot B : le jeton falsifié (non signé) se lit `nil` : le cookie brut est testé pour être effacé.
- Piège : le test pare-feu `rate_limit` partage `Rails.cache` (memory_store) entre requêtes d'un test ; `Rails.cache.clear` en `setup`.
- Après fusion (2026-12-03) : `test/system/role_homes_test.rb:52` échouait sur Develop. Après « Se déconnecter » puis retour arrière, la page privée rechargée renvoie vers `/login`, rendu frais par le serveur (`no-store`) : l'écran reconnu y dit « Bonjour Aya ». C'est voulu (ADR-0149 §4, §7 ; PRD, scénario « déconnexion garde l'appareil ») et ne contredit pas ADR-0133 §4.2, qui interdit de réafficher une page de l'élève, ni le PRD (« pas de prénom réaffiché depuis le cache ») : rien ne sort du cache. L'assertion `assert_no_text "Aya"` datait d'avant l'écran reconnu ; elle devient : `#student_menu` absent, `#known-greeting` présent, et aucun nom de famille (porté par « Mon compte », jamais par l'écran reconnu). Aucun changement de comportement.

## Dette laissée derrière

Ce qu'on a consciemment choisi de ne pas faire, et ce qu'il faudra reprendre.

| Quoi | Pourquoi reporté | Chantier de suivi |
|---|---|---|
| | | |

## Clôture

| | |
|---|---|
| **Livré le** | AAAA-MM-JJ |
| **PR** | |
| **ADR produits** | |
| **UDR produits** | |

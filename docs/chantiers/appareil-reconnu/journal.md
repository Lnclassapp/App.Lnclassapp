# Journal — Appareil reconnu : le code seul pour se reconnecter

> Rempli **pendant** le chantier, pas reconstitué à la fin. C'est ici que se capitalise ce qui ne rentre ni dans un ADR ni dans un commit.

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-12-02 | Jeton d'appareil aléatoire, haché en base, comptes retenus côté serveur | Rien d'identifiant dans le navigateur ; révocation par suppression de ligne | ADR-XXXX-appareil-reconnu |

## À trancher

> Décisions laissées ouvertes ou tranchées par défaut par un agent, en attente du porteur. Relevées chaque jour à 12 h par la boîte de décisions (`docs/workflows/contrat-de-session.md`). Le porteur coche `[x]` et écrit sa réponse à la suite.
> Format d'une entrée : `- [ ] AAAA-MM-JJ · <slug ou PR> · <question> — appliqué : <option> ; autres : <options> ; recommandé : <option>`.

- [x] 2026-12-02 · #739 · Six décisions de cadrage (rôles, retenue automatique, masque, oubli, entrées) — tranchées par le porteur, détail dans `plan.md` § Décisions ouvertes.
- [ ] 2026-12-02 · Lot 0 · Nom du port : `Ports::Identity::KnownDeviceRepositoryPort` (convention `*_port.rb`) au lieu de `known_device_repository.rb` du plan — appliqué : suffixe `Port` ; autres : nom du plan ; recommandé : suffixe `Port`.
- [ ] 2026-12-02 · Lot 0 · Clés I18n de l'écran reconnu : `config/locales/identity/known_account.fr.yml` (les locales sont par contexte, pas de `fr.yml` unique) — appliqué : nouveau fichier ; recommandé : idem.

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

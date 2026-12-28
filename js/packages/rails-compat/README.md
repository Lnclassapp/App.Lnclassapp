# rails-compat

Lit et écrit ce que Rails 8.1 garde chez l'utilisateur et en base : cookies, jetons, valeurs chiffrées, jeton CSRF, flash.
`node:crypto` seul, aucune dépendance.

**Règles**

- Un jeton invalide rend `null` (ou `false`), jamais une erreur. Une erreur de programmation (clé trop courte, cookie de plus de 4 Ko) lève.
- Toute lecture contrôle la signature, le but et l'expiration.
- `OfflinePackSigner.read` rend aussi les jetons périmés : regarde `status`, « expired » n'autorise rien.
- Le jeton CSRF vit dans la session : appelle `ensureCsrfSecret`, puis repose le cookie avec `writeSession`.
- `verifiedRequest` attend l'adresse publique du site. Derrière un proxy, elle vient des réglages, pas de l'en-tête `Host`.
- Rails relit ce que Node écrit seulement si les réglages de Rails ne changent pas : `config.load_defaults` 8.1.

**Tests** : `pnpm test` compare à des valeurs du vrai Rails, sans Ruby. `pnpm live` rejoue l'échange par HTTP, avec Ruby : voir [`test/rails`](test/rails/README.md).

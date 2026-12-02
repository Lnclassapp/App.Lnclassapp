# UDR-XXXX : Écran « Bonjour <prénom> » sur un appareil reconnu
<!-- index
titre: Écran appareil reconnu
statut: Proposé
adr-lie: [XXXX](../adr/XXXX-appareil-reconnu.md)
problematique: Comment se reconnecter avec le seul code sur un appareil qui retient jusqu'à 3 comptes
-->

| | |
|---|---|
| **Statut** | Proposé |
| **Date** | 2026-12-02 |
| **Chantier** | `docs/chantiers/appareil-reconnu` |
| **ADR lié** | ADR-XXXX-appareil-reconnu |
| **Remplacé par** | — |

---

## 1. Contexte

Sur son propre téléphone, l'utilisateur retape à chaque retour son numéro puis son code (UDR-0189). Wave et Djamo, qu'il utilise tous les jours, ne demandent que le code : l'écran l'accueille par son prénom.

## 2. Décision

Quand le navigateur porte un jeton d'appareil valide avec au moins un compte (ADR-XXXX), `/login`, `/student` et `/teacher` affichent l'écran reconnu (`@stage = :known`) au lieu de l'étape numéro. Le compte du haut de la liste (le plus récent) s'affiche ; les autres sont derrière « Changer de compte », un `<details>` natif (fonctionne sans JS, pas de modale). Les 4 cases et l'envoi au 4e chiffre sont ceux d'UDR-0189 §3.6 : aucun nouveau composant de saisie.

Registre : « vous » sur `/login` et `/teacher`, « tu » sur `/student` (UDR-0189 §3.4).

## 3. Règles d'implémentation

### 3.1 Écran reconnu (`@stage = :known`)

- Partiel : `app/views/identity/sessions/_known_account.html.erb`, rendu dans `ui_card` existant de `new.html.erb`.
- De haut en bas, centrés :
  1. Avatar rond 64 px : initiale du prénom, fond `bg-primary/10`, texte `text-primary`, `aria-hidden="true"`.
  2. `h1#known-greeting` « Bonjour <prénom> » (`text-2xl font-semibold`).
  3. `p` « Entrez votre code pour vous connecter » (`/student` : « Entre ton code pour te connecter »), `text-muted`.
  4. `p#known-masked-number` : numéro masqué, `font-mono tracking-wide`, `aria-label` « Numéro se terminant par <2 derniers chiffres> ».
  5. `form#session-known-form` (`POST /session`) : `hidden session[device_account]` = `public_id`, puis `render "shared/pin_pad"` (champ `session[pin]`, `autofocus`, `inputmode="numeric"`, `autocomplete="current-password"`). Pas de champ `username` caché : le numéro n'est pas dans la page.
  6. Lien `a#known-forgot-pin` « J'ai oublié mon code » → `new_identity_pin_reset_path` (sans numéro).
  7. `details#known-switch`, toujours présent (au moins « Utiliser un autre numéro ») : `summary` « Changer de compte » ; dedans, une liste plate de boutons (un par autre compte : avatar 40 px + prénom + numéro masqué), formulaire `GET` vers la même page avec `account=<public_id>` ; dernier élément « Utiliser un autre numéro » → `new_session_path(fresh: 1)`.
  8. Bouton secondaire discret `button#known-forget` « Oublier cet appareil » : `button_to` `DELETE known_device_account_path(public_id)`, `data-turbo-confirm` « Ce compte ne sera plus proposé sur cet appareil. »
  9. Lien « Besoin d'aide ? » : le lien d'aide actuel de l'écran de connexion.
- Tokens : variables du design system uniquement ; cibles tactiles ≥ 48 px ; espacements `gap-4` dans la carte, comme UDR-0189.

### 3.2 Comportement

- Envoi au 4e chiffre (`identity/pin_pad_controller`), inchangé.
- Code faux : 422, même écran, « Code secret incorrect. » sur le champ (`aria-invalid="true"`), cases vidées, focus sur la première.
- Verrou : 429, alerte en tête de carte, comme UDR-0189 §3.2.
- Choix d'un autre compte : rechargement complet de la page, le compte choisi affiché (pas de Turbo Frame : l'écran est léger, et la page reste en `no-store`).
- Oublier : 303 vers `/login` ; l'écran suivant est l'autre compte s'il en reste, sinon l'étape numéro, avec la notice « Cet appareil ne propose plus ce compte. »
- Après connexion réussie : redirection actuelle selon le rôle (ou étape second facteur).

### 3.3 États obligatoires

- **Vide** : aucun compte valide → étape numéro d'UDR-0189, inchangée.
- **Chargement** : bouton et cases désactivés pendant l'envoi (`aria-busy="true"` sur le formulaire), comme UDR-0189.
- **Erreur** : code faux (422) et verrou (429) ci-dessus ; débit dépassé (429) même alerte qu'aujourd'hui.
- **Succès** : redirection.

### 3.4 Accessibilité

- `h1` unique ; le `summary` est focusable au clavier ; ordre de tabulation : cases → « J'ai oublié mon code » → « Changer de compte » → « Oublier cet appareil » → « Besoin d'aide ? ».
- Les boutons de compte ont un `aria-label` « Se connecter en tant que <prénom> ».
- Contraste AA en clair et sombre.

## 4. Conséquences

- L'étape numéro n'est plus le premier écran pour un appareil reconnu ; elle reste joignable en un geste.
- Interdit : afficher le numéro entier, le nom de famille, le rôle ou l'école sur cet écran ; préremplir le numéro dans « J'ai oublié mon code » depuis le navigateur.
- Captures à fournir : 390 px et ordinateur, clair et sombre, `<details>` ouvert et fermé.

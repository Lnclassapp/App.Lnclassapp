# ADR-XXXX : Un appareil reconnu retient jusqu'à 3 comptes par un jeton aléatoire, jamais par le numéro
<!-- index
titre: Appareil reconnu, jeton d'appareil
statut: Accepté
problematique: Comment éviter de retaper son numéro sur un appareil connu sans affaiblir la connexion par code
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-02 |
| **Chantier** | `docs/chantiers/appareil-reconnu` |
| **Remplace** | — |
| **Remplacé par** | — |

---

## 1. Contexte et problématique

Depuis ADR-0148, la connexion se fait en deux temps : le numéro, puis le code à 4 chiffres. La session dure 30 jours sans usage, 12 h pour l'équipe et la direction (ADR-0050). À chaque expiration ou déconnexion, l'appareil a tout oublié et l'utilisateur retape son numéro. Le porteur veut le modèle Wave/Djamo : l'appareil retient le compte, l'utilisateur ne tape que son code.

Le risque : faire d'un appareil retenu une porte d'entrée. Un téléphone est souvent partagé (fratrie, parents), un ordinateur d'école l'est toujours. Ce qui est retenu ne doit ni connecter, ni révéler plus que ce que l'utilisateur voit déjà sur Wave, ni survivre à un changement de code.

## 2. Moteurs de décision

- Le code reste le seul facteur de connexion ; le verrou par compte (ADR-0050) et les débits par adresse (ADR-0148 §4.2) restent les seuls freins, inchangés.
- Rien d'identifiant côté navigateur : un cookie volé ne doit pas donner le numéro.
- Révocation simple et sûre : là où les sessions sont déjà renouvelées.
- Réutiliser l'existant : haché HMAC des jetons de session (`SecretDigest`), cookie signé comme `session_token`.

## 3. Options envisagées

| Option | Pourquoi elle tenait la route | Pourquoi elle a été écartée |
|---|---|---|
| A — Allonger la session (« rester connecté ») | Rien à construire | Ce n'est pas la demande : l'appareil resterait connecté, sans code. Un téléphone prêté ouvre le compte |
| B — Garder le numéro dans un cookie ou dans `localStorage` | Simple, sans table | Le numéro en clair (ou chiffré, déchiffrable par le serveur seulement mais rejouable) vit dans le navigateur ; `localStorage` est lisible par tout script de la page |
| C — Jeton d'appareil aléatoire, haché en base, comptes rattachés côté serveur | Le navigateur ne porte qu'un secret sans signification ; révocation par simple suppression de ligne | Une table et un cookie de plus |

## 4. Décision

> **Nous retenons l'option C.**

1. **Jeton.** À la première connexion réussie sur un navigateur, le serveur tire 32 octets aléatoires (`SecureRandom.urlsafe_base64(32)`) et les pose dans le cookie `device_token` : signé, `httponly`, `secure` hors local, `same_site: :lax`, durée 1 an. La base ne garde que `SecretDigest.hmac(jeton)` dans `known_devices.token_digest`. Le jeton n'est jamais journalisé. **Il est renouvelé à chaque connexion réussie** (nouveau tirage, nouveau haché, cookie reposé) : un jeton déposé à l'avance dans le navigateur d'une victime ne survit pas à sa connexion (revue de sécurité, 2026-12-02).
2. **Comptes retenus.** `known_device_accounts` rattache un compte à un appareil, avec un `public_id` opaque (celui que le formulaire envoie), et `last_used_at`. **3 au plus** par appareil : au 4e, la ligne au `last_used_at` le plus ancien est supprimée. L'ordre d'affichage est `last_used_at` décroissant.
3. **Quels rôles, quand retenir.** Tous les rôles, équipe et direction comprises (porteur, 2026-12-02), automatiquement. À l'ouverture d'une session complète seulement : après le code pour élève et enseignant, après le second facteur pour l'équipe, seul rôle qui en a un dans le code actuel (la direction n'en a pas : elle est retenue dès le bon code, comme sur l'écran numéro ; décision de sécurité laissée au porteur, `journal.md` § À trancher). Jamais sur un échec, jamais avant le second facteur.
4. **Ce qui s'affiche.** Prénom et numéro masqué, calculés côté serveur. Masque : `05 84 2• •• 85` (chiffres 6 à 8 masqués), point médian `•`. Jamais le numéro entier, le nom de famille, le rôle ni l'école dans la page ou ses attributs.
5. **Connexion depuis l'écran reconnu.** Le formulaire envoie `session[device_account]` (le `public_id`) et `session[pin]`. Le serveur retrouve l'appareil par le haché du cookie, puis le compte **parmi ceux de cet appareil seulement**, puis appelle le cas d'usage d'authentification existant avec le numéro du compte : même verrou par compte, même compteur de codes faux par adresse, même message d'échec. Un `public_id` qui n'appartient pas à cet appareil répond comme un code faux.
6. **Révocation.**
   - changement de code, de numéro, récupération du code : suppression de **toutes** les lignes `known_device_accounts` du compte, dans les cas d'usage qui appellent déjà `SessionRenewal` ;
   - « Oublier cet appareil » : suppression de la ligne du compte affiché ; si l'appareil n'a plus de compte, suppression de l'appareil et du cookie ;
   - 90 jours sans connexion par cet appareil (`last_used_at`) : la ligne est ignorée à la lecture et supprimée par la purge quotidienne ;
   - compte désactivé ou supprimé : ligne ignorée à la lecture, supprimée par la contrainte de clé étrangère (`on_delete: :cascade`).
7. **Déconnexion.** Elle détruit la session et garde le jeton d'appareil. `Clear-Site-Data` reste limité à `"cache"` ; l'élargir à `"cookies"` effacerait le jeton et exige de revoir cet ADR.
8. **Cache.** L'écran reconnu est servi en `Cache-Control: no-store` (concern `SecretResponse`) : le bouton retour ne réaffiche pas un prénom oublié, et la page n'entre pas en bfcache.
9. **Existence.** L'écran reconnu ne révèle un compte qu'au navigateur qui s'y est connecté ; ADR-0148 révèle déjà qu'un numéro est inscrit. Aucune fuite nouvelle.

## 5. Conséquences

### 🟢 Positives

- Retour sur un appareil connu : 4 chiffres au lieu de 14.
- Un cookie volé ne connecte personne et ne donne que prénom et numéro masqué.
- Un changement de code fait le ménage sur tous les appareils, sans nouvelle action de l'utilisateur.

### 🔴 Coûts consentis

- Sur un appareil partagé, le prénom et 7 chiffres du numéro sont visibles à qui l'ouvre. C'est le modèle Wave, voulu par le porteur.
- Un tiers sur un appareil partagé peut épuiser les 5 essais d'un compte retenu et le verrouiller. C'était déjà possible avec le numéro ; l'écran le rend plus facile. Le verrou reste par compte, la récupération assistée inchangée.
- Deux tables, un cookie, une purge quotidienne de plus.
- Un utilisateur qui efface ses cookies retape son numéro : voulu.

## 6. Notes d'implémentation

```ruby
# app/controllers/concerns/authentication.rb : même forme que session_token
cookies.signed[:device_token] = {
  value: token, expires: 1.year, httponly: true,
  secure: !Rails.env.local?, same_site: :lax
}
```

Le haché : `Entities::Identity::SecretDigest.hmac(token, key:)`, comme `sessions.token_digest`.

## 7. Comment vérifier que la décision est respectée

- Tests de contrôleur : attributs du cookie, absence du numéro en clair dans le corps de `/login`, `Cache-Control: no-store`, `public_id` d'un autre appareil refusé comme un code faux.
- Tests de cas d'usage : révocation dans `ChangeOwnPin`, `ChangeOwnContact`, `ResetPinWithCode` ; 3 comptes au plus ; 90 jours.
- Test d'intégration : 5 codes faux depuis l'écran reconnu verrouillent le compte.
- Test : un compte à second facteur n'est pas retenu avant sa validation.

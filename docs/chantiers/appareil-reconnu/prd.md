# PRD — Appareil reconnu : le code seul pour se reconnecter

> Les specs sont figées ici. Toute évolution après la phase 3 se fait par modification explicite de ce fichier, pas par improvisation dans le code.

## 1. Contexte

Un appareil où l'utilisateur s'est déjà connecté retient son compte (3 au plus) ; au retour, il voit « Bonjour <prénom> » et ne tape que son code. L'appareil garde un jeton aléatoire, jamais le numéro ; le code, le verrou ADR-0050, les débits et le second facteur restent ceux d'aujourd'hui. Voir le [memo](memo.md).

## 2. Acteurs et permissions

| Acteur | Peut | Ne peut pas |
|---|---|---|
| Visiteur sur un appareil reconnu | Voir le prénom et le numéro masqué des comptes retenus sur cet appareil ; taper le code de l'un d'eux ; changer de compte ; utiliser un autre numéro ; oublier l'appareil pour le compte affiché | Voir un numéro en clair, un nom de famille, un rôle, une école ; se connecter sans code ; contourner le verrou ou le second facteur |
| Utilisateur connecté (tout rôle) | Se déconnecter en gardant l'appareil ; être retenu automatiquement à chaque connexion réussie | Retenir un compte sans connexion réussie |
| Team, direction (second facteur) | Comme ci-dessus ; le second facteur est demandé après le code | Être retenus avant d'avoir validé le second facteur |
| Visiteur sans jeton valide | L'écran numéro actuel (UDR-0189) | — |

Règle d'autorisation : `Identity::SessionPolicy` inchangée pour l'ouverture de session ; le jeton d'appareil n'ouvre aucun droit, il sélectionne un compte.

## 3. Parcours utilisateur

### Chemin nominal

1. L'utilisateur se connecte normalement (numéro, code, second facteur s'il y a lieu). À la réussite, l'appareil retient son compte (jeton posé ou réutilisé, compte placé en tête).
2. Il se déconnecte, ou sa session expire.
3. Il ouvre `/login` (ou `/student`, `/teacher`) : écran reconnu — avatar, « Bonjour <prénom> », « Entrez votre code pour vous connecter », numéro masqué, 4 cases, « J'ai oublié mon code », « Besoin d'aide ? ».
4. Il tape ses 4 chiffres : envoi au 4e chiffre ; session ouverte (puis second facteur s'il y a lieu) ; arrivée sur l'accueil de son rôle.

### Chemins alternatifs et erreurs

| Situation | Comportement attendu |
|---|---|
| Code faux | 422, « Code secret incorrect. », cases vidées, le compte reste affiché ; compteur ADR-0050 incrémenté pour ce compte |
| 5e code faux | Verrou par compte (ADR-0050), alerte actuelle, lien « J'ai oublié mon code » |
| Débit par adresse dépassé | 429, message actuel |
| « Changer de compte » | Liste des autres comptes retenus (prénom + numéro masqué) et « Utiliser un autre numéro » |
| « Utiliser un autre numéro » | Écran numéro actuel ; les comptes retenus restent |
| « Oublier cet appareil » | Le compte affiché sort de l'appareil ; s'il n'en reste aucun, le cookie est effacé ; arrivée sur l'écran suivant (autre compte ou écran numéro) |
| « J'ai oublié mon code » | Parcours de récupération actuel, numéro **non** prérempli côté navigateur |
| Changement de code, de numéro, récupération réussie | Le compte sort de tous les appareils |
| 90 jours sans connexion sur cet appareil | Le compte sort de cet appareil à la prochaine lecture |
| 4e compte retenu | Le moins récemment utilisé sort |
| Jeton inconnu, falsifié ou sans compte valide | Écran numéro, cookie effacé, aucune erreur |
| Bouton retour après « Oublier » ou déconnexion | Pas de prénom réaffiché depuis le cache |

## 4. Critères d'acceptation

```gherkin
Scénario: connexion réussie retient l'appareil
  Étant donné un élève qui se connecte avec son numéro et son code
  Alors un cookie d'appareil HttpOnly, Secure hors local, SameSite=Lax est posé
  Et il ne contient ni le numéro, ni le prénom, ni l'identifiant du compte
  Et la base ne garde que le haché du jeton

Scénario: retour sur un appareil reconnu
  Étant donné un enseignant retenu sur cet appareil et déconnecté
  Quand il ouvre /login
  Alors il voit « Bonjour <prénom> » et son numéro masqué
  Et la page ne contient nulle part son numéro en clair
  Et la réponse porte Cache-Control: no-store
  Quand il tape son bon code
  Alors il est connecté sans avoir tapé son numéro

Scénario: le code faux compte pour le verrou du compte
  Étant donné un compte retenu sur l'appareil
  Quand 5 codes faux sont tapés depuis l'écran reconnu
  Alors le compte est verrouillé comme par l'écran numéro (ADR-0050)

Scénario: second facteur conservé
  Étant donné un membre de l'équipe retenu sur l'appareil
  Quand il tape son bon code
  Alors le second facteur lui est demandé avant tout accès
  (la direction n'a pas de second facteur dans le code actuel : comportement inchangé, figé par un test)

Scénario: jeton renouvelé à la connexion
  Étant donné un cookie d'appareil déposé avant la connexion
  Quand l'utilisateur se connecte
  Alors le cookie est remplacé par un nouveau jeton
  Et l'ancien jeton ne retrouve aucun compte

Scénario: un compte à second facteur n'est retenu qu'après le second facteur
  Étant donné un membre de l'équipe qui tape son bon code sans valider le second facteur
  Alors son compte n'est pas retenu sur l'appareil

Scénario: trois comptes au plus
  Étant donné trois comptes retenus sur l'appareil
  Quand un quatrième se connecte
  Alors le compte le moins récemment utilisé n'est plus proposé
  Et le quatrième s'affiche en premier

Scénario: changer de compte
  Étant donné deux comptes retenus
  Quand l'utilisateur choisit « Changer de compte » puis l'autre compte
  Alors l'écran affiche le prénom de l'autre compte et ses 4 cases

Scénario: déconnexion garde l'appareil
  Étant donné un utilisateur connecté et retenu
  Quand il se déconnecte
  Alors /login affiche l'écran reconnu à son prénom

Scénario: oublier l'appareil
  Étant donné un seul compte retenu
  Quand l'utilisateur choisit « Oublier cet appareil »
  Alors le cookie d'appareil est effacé et l'écran numéro s'affiche

Scénario: révocation au changement de code, de numéro et à la récupération
  Étant donné un compte retenu sur deux appareils
  Quand le titulaire change son code (ou son numéro, ou récupère son code)
  Alors le compte n'est plus proposé sur aucun des deux appareils

Scénario: expiration après 90 jours sans usage
  Étant donné un compte retenu dont la dernière connexion sur l'appareil date de 91 jours
  Quand /login est ouvert
  Alors le compte n'est pas proposé

Scénario: jeton falsifié
  Étant donné un cookie d'appareil inconnu
  Quand /login est ouvert
  Alors l'écran numéro s'affiche, sans erreur, et le cookie est effacé

Scénario: un compte d'un autre appareil n'est pas sélectionnable
  Étant donné l'identifiant d'entrée d'un compte retenu sur un autre appareil
  Quand il est envoyé avec un code depuis cet appareil
  Alors la réponse est celle d'un code incorrect et aucune session n'est ouverte
```

## 5. Modélisation préliminaire

| Couche | Éléments prévus |
|---|---|
| Domaine | `Entities::Identity::KnownDevice`, `KnownDeviceAccount`, valeur `MaskedContact` (masque du numéro) ; port `Ports::Identity::KnownDeviceRepository` ; use cases `RememberDeviceAccount`, `ListDeviceAccounts`, `AuthenticateOnKnownDevice` (délègue à `Authenticate`), `ForgetDeviceAccount` ; révocation dans `ChangeOwnPin`, `ChangeOwnContact`, `ResetPinWithCode` |
| Infrastructure | migration : tables `known_devices` (`token_digest` unique, horodatages) et `known_device_accounts` (`known_device_id`, `user_id`, `public_id`, `last_used_at`, unique par paire) ; `Orm::Identity::KnownDevice*` ; repository ; tâche de purge des entrées de plus de 90 jours |
| Delivery | `Identity::SessionsController#new` (étape `:known`), `#create` (`session[device_account]` + `session[pin]`) ; route `DELETE /known_device_accounts/:public_id` (oublier) ; concern de cookie d'appareil dans `Authentication` |
| UI | partiel `identity/sessions/_known_account`, liste « Changer de compte » (`<details>` sans JS), réutilise `shared/_pin_pad` et `identity/pin_pad_controller` |

## 6. Décisions rattachées

- ADR-XXXX-appareil-reconnu — jeton d'appareil, stockage, révocation
- UDR-XXXX-ecran-appareil-reconnu — écran « Bonjour <prénom> », changer de compte, oublier

## 7. Mesures

| Métrique | Avant | Cible | Après |
|---|---|---|---|
| Saisies pour revenir sur un appareil connu | numéro (10) + code (4) | code (4) | |

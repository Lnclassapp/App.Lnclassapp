# Memo — Appareil reconnu : le code seul pour se reconnecter

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | planifié |
| **Ouvert le** | 2026-12-02 |
| **Branche** | `feature/appareil-reconnu` |
| **Programme** | — |

---

## Le problème

À chaque connexion, l'utilisateur retape son numéro puis son code (ADR-0148, UDR-0189), même sur le téléphone qu'il utilise tous les jours. La session dure 30 jours sans usage (12 h pour l'équipe et la direction) ; dès qu'elle expire ou qu'il se déconnecte, l'appareil a tout oublié. Les applications de référence de nos utilisateurs (Wave, Djamo) ne demandent que le code sur un appareil déjà connu.

## Pour qui

Tous les rôles (élève, enseignant, direction, équipe) au moment de revenir dans l'application sur un appareil où ils se sont déjà connectés. Les téléphones partagés (fratrie, parent) sont le cas courant : jusqu'à 3 comptes par appareil.

## Pourquoi maintenant

Demande du porteur du 2026-12-02. La connexion « numéro d'abord » vient d'être livrée (ADR-0148) : c'est le moment de supprimer l'étape numéro pour les retours, avant que l'habitude de la double saisie s'installe.

## Hors périmètre

- Empreinte digitale, reconnaissance faciale, WebAuthn (chantier ultérieur, décision du porteur).
- Le second facteur de l'équipe et de la direction : inchangé, toujours demandé après le code.
- La durée des sessions (ADR-0050) : inchangée. L'appareil reconnu ne prolonge aucune session ; il évite seulement de retaper le numéro.
- Une liste « mes appareils » dans le profil, avec révocation à distance (suivi possible).
- Le verrou par compte (ADR-0050) et les débits par adresse (ADR-0148 §4.2) : inchangés.
- L'application Android : elle hérite du web, aucun travail natif.

## Ce que le grill a révélé

> Le porteur a tranché les points de produit dans sa demande ; le grill a porté sur la sécurité et les cas limites, avec la carte du code existant.

| Question posée | Réponse | Conséquence sur le chantier |
|---|---|---|
| Quels rôles ? | Tous, sauf exclusion pour raison de sécurité, à poser au porteur | Équipe et direction : le second facteur reste exigé après le code. Exclusion de l'équipe posée en question ouverte |
| Combien de comptes par appareil ? | 3 au plus ; le dernier utilisé s'affiche, « Changer de compte » liste les autres | Au 4e, le compte le moins récemment utilisé sort de l'appareil |
| Déconnexion et oubli ? | « Déconnexion » garde l'appareil ; « Oublier cet appareil » efface | Deux actions distinctes ; la déconnexion actuelle ne touche pas le jeton d'appareil |
| Le jeton d'appareil vaut-il une session ? | Non : il ne donne que l'écran « Bonjour <prénom> » ; le code reste exigé | Un jeton volé ne révèle que le prénom et le numéro masqué ; il ne connecte personne |
| Que garde le navigateur ? | Un jeton aléatoire seul, dans un cookie HttpOnly, Secure, SameSite=Lax | Ni numéro, ni prénom, ni identifiant de compte côté navigateur ; le serveur garde le haché du jeton |
| Quand le compte sort-il de l'appareil ? | Changement de code, de numéro, récupération du code, « Oublier », 90 jours sans usage | Révocation branchée sur les trois cas d'usage existants qui renouvellent déjà les sessions |
| Le verrou ADR-0050 change-t-il ? | Non : 5 codes faux verrouillent le compte, comme aujourd'hui, et les débits par adresse s'appliquent | Le code tapé sur l'écran reconnu passe par le même cas d'usage d'authentification |
| Fuite d'existence ? | Sur un appareil reconnu, le prénom s'affiche : c'est voulu, l'utilisateur s'y est connecté | Aucune fuite nouvelle au-delà d'ADR-0148 (qui révèle déjà un numéro inscrit) |
| Page en cache après « Oublier » ou déconnexion ? | Le bouton retour ne doit pas réafficher un prénom effacé | Écran reconnu servi en `no-store` ; « Oublier » suit la règle `Clear-Site-Data: "cache"` déjà en place |
| `Clear-Site-Data` efface-t-il le jeton ? | Aujourd'hui `"cache"` seul : le jeton survit à la déconnexion, voulu | Interdit d'élargir à `"cookies"` sans revoir cet ADR (écrit dans l'ADR) |
| Le masque du numéro (« 05 84 2• •• 85 ») ? | Exemple du porteur : 7 chiffres sur 10 visibles | Appliqué tel quel ; un masque plus fort est posé en question ouverte |

## Cas limites identifiés

- Compte verrouillé (5 codes faux) : l'écran reconnu s'affiche, le code faux mène au même message et à « J'ai oublié mon code ».
- Compte désactivé, supprimé ou dont le rôle change : il disparaît de la liste à la lecture, sans erreur.
- Numéro changé depuis un autre appareil : le compte sort de tous les appareils ; l'utilisateur repasse par l'écran numéro.
- 4e compte sur un appareil : le moins récemment utilisé sort.
- Cookie présent mais tous les comptes expirés ou révoqués : écran numéro actuel, cookie effacé.
- Cookie falsifié ou inconnu : écran numéro actuel, aucune erreur visible.
- Même compte sur 5 appareils : chaque appareil a sa propre entrée, révoquée ensemble au changement de code.
- Élève qui se connecte sur l'ordinateur de l'école : l'appareil retient son prénom pour le suivant ; « Oublier cet appareil » est l'issue (question ouverte sur le choix explicite).
- Session ouverte et compte reconnu : `/login` redirige comme aujourd'hui vers l'accueil, l'écran reconnu ne sert qu'aux visiteurs déconnectés.

## Questions encore ouvertes

Voir `plan.md` § Décisions ouvertes.

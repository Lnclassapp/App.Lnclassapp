# Inventaire — Google Play et données des mineurs

> Relevé du 2026-12-28, sans test dans la Play Console. **[Lu]** : page ouverte et lue. **[Extrait]** : l'aide de Google et les sites ivoiriens étaient bloqués depuis la session ; le texte vient d'un moteur de recherche. **À rouvrir avant de s'y fier.** Les numéros renvoient aux sources, en bas.

## 1. Abonnement par carte à code

| Question | Réponse |
|---|---|
| Se connecter à un compte activé sur le site | **Oui.** L'app peut donner accès à un contenu payé ailleurs, si rien ne s'achète dedans [1] |
| Saisir le code de la carte dans l'app | **Non trouvé.** Un abonnement éducatif payé dans l'app doit passer par Google [2]. Un code acheté en boutique n'est ni permis ni interdit noir sur blanc : zone grise |
| Afficher le prix ou dire où acheter | **Risqué.** Une phrase sans lien semble permise à une app sans achat, mais la même page interdit de pousser à acheter hors de l'app [1]. Bouton ou lien vers une page qui mène au paiement : interdit [1] |
| Parler du prix hors de l'app (site, message, affiche) | **Oui**, libre [1] |

**Côte d'Ivoire** : absente des listes de pays où un autre paiement est permis [3]. L'ouverture de 2026 vise les États-Unis, l'Europe et le Royaume-Uni [4], puis l'Australie et le Japon [5]. **« Reste du monde » : 30 septembre 2027** [5] ; conditions pour la Côte d'Ivoire non trouvées. La décision de justice américaine ne vaut que pour les utilisateurs des États-Unis [6].

## 2. Élèves de moins de 13 ans

- La politique « Familles » s'applique **dès qu'une tranche d'âge déclarée contient des moins de 13 ans** ; 13-15 ans seul ne la déclenche pas [7].
- Notre dossier se contredit : l'ADR-0070 suppose 13 ans et plus, mais le produit va **de la 6e** à la Terminale. Déclarer 13 ans et plus en visant la 6e serait risqué (notre lecture).

Si l'on déclare aussi des moins de 13 ans (public mixte) [8] :

- **Publicité** : jamais ciblée pour un enfant, et par des outils certifiés. Lnclass : ne pas en mettre.
- **Outils tiers** : non prévus pour les enfants, ils passent derrière une question d'âge neutre ou ne collectent rien sur eux. Connexion Google : facultative au plus.
- **Identifiant publicitaire** : ne pas l'envoyer. Firebase crée un identifiant par installation, à déclarer [9].
- **Échanges entre élèves** (salles de révision) : rappel de sécurité avant tout échange, action d'un adulte avant de partager des données personnelles. Discussion anonyme : interdite.

## 3. Compte développeur et installation à la main

| Sujet | Personnel | Organisation |
|---|---|---|
| Test fermé avant la sortie | 12 testeurs inscrits, 14 jours de suite, si créé après le 13 novembre 2023 [10] | Non exigé [10] ; un témoignage contraire sur le forum |
| Papiers | Pièce d'identité, e-mail vérifié [11] | En plus : document officiel, **numéro D-U-N-S**, téléphone [11] ; site web vérifié [12] |
| Frais | 25 $, une fois [13] | 25 $, une fois [13] |

- **D-U-N-S** : gratuit, jusqu'à 28 jours [14] ou 30 [11]. Démarche propre à la Côte d'Ivoire : non trouvée. Le nom doit être celui du registre. Un compte personnel peut devenir organisation, pas l'inverse [15].
- **Vérification des développeurs** : depuis le 30 septembre 2026, seulement au Brésil, en Indonésie, à Singapour et en Thaïlande, et pour certains magasins. **Monde entier en 2027, date précise non trouvée** [12].
- **APK installé à la main en Côte d'Ivoire** : pas touché aujourd'hui. Après l'extension : app enregistrée, compte gratuit limité à 50 téléphones (usage non commercial), ou réglage avancé avec 24 h d'attente [14][16].
- **`adb install`** : jamais touché, sans attente [14].

## 4. Règles techniques à la publication

| Règle | Exigence |
|---|---|
| Version visée | Android 16 (API 36) depuis le 31 août 2026 [17] ; **Android 17 (API 37) en août 2027** [18] |
| **Nouveau, avril 2027** | 3 captures sur téléphone pliable ; l'app remplit tout écran et garde le texte saisi à la rotation. Sinon, ni publication ni mise à jour [18] |
| Pages mémoire de 16 Ko | Exigées ; **mises à jour bloquées dès le 1er février 2027** sans elles. Rien à faire sans code natif [19] |
| 64 bits | Obligatoire pour tout code natif [20] |
| Android minimum | Aucun minimum imposé trouvé |
| Sécurité des données | Formulaire exigé dès le test fermé, pas pour le test interne [21] |
| Confidentialité | Page web publique, liée sur la fiche **et** dans l'app [22] |
| Suppression du compte | Demande possible **dans l'app et sur une page web** [23]. Aujourd'hui, elle passe par un appel au support : à construire |
| Examen par Google | Fournir un compte de démonstration actif [22] |
| Site dans une coque | Interdit **sans l'accord du propriétaire du site** ; une app doit avoir une vraie utilité [24]. Écrans embarqués et site à nous : risque faible (notre lecture) |

## 5. Loi ivoirienne n° 2013-450 (ARTCI)

- **Déclaration préalable** : c'est la règle générale. L'ARTCI a un mois, renouvelable une fois ; **son silence vaut refus** [25].
- **Autorisation préalable** : entre autres pour un transfert **hors CEDEAO** [25][26]. À vérifier pour nos hébergeurs et Firebase. Les **numéros de téléphone** y seraient aussi soumis selon un cabinet [25], mais les copies de la loi diffèrent.
- **Mineur** : moins de 18 ans. Le consentement peut venir du représentant légal [26]. **Âge où l'élève consent seul : non trouvé.**
- **Contrôles sur place annoncés dès janvier 2027** [27].
- Le reste relève d'un **avocat** : formalité exacte, accord des parents, transferts.

## Usage de cette page

Le porteur a décidé le 2026-12-28 de commencer par la PWA. Cette page sert le jour où une app de magasin est décidée ; tout est alors à rouvrir. La partie 5 (loi ivoirienne) vaut dès maintenant.

## À décider par le porteur

- **Âge** : avec la 6e, déclarer un public mixte, ou réserver l'app aux 13 ans et plus ? Recommandé : compter les élèves de moins de 13 ans, puis choisir avec l'avocat.
- **Compte** (plus tard) : recommandé, organisation.
- **Carte** (plus tard) : recommandé, activer sur le site seulement et poser la question par écrit à Google.
- **ARTCI** : confier le dossier à un avocat sans attendre l'app.

## Sources (consultées le 2026-12-28)

- **[Lu]** [4] [Blog Android, 24 juin 2026](https://developer.android.com/blog/posts/expanded-billing-choice-and-lower-fees-on-google-play) · [12] [Guide de vérification](https://developer.android.com/developer-verification/guides) · [14] [Questions fréquentes](https://developer.android.com/developer-verification/guides/faq) · [16] [Compte limité](https://developer.android.com/developer-verification/guides/limited-distribution) · [17] [Version visée](https://developer.android.com/google/play/requirements/target-sdk) · [18] [Blog Android, 18 novembre 2026](https://developer.android.com/blog/posts/google-play-adaptive-quality-standards) et [niveau 3](https://developer.android.com/docs/quality-guidelines/adaptive-app-quality/tier-3) · [19] [16 Ko](https://developer.android.com/guide/practices/page-sizes) · [20] [64 bits](https://developer.android.com/google/play/requirements/64-bit)
- **[Extrait] Aide Google** [1] [10281818](https://support.google.com/googleplay/android-developer/answer/10281818) · [2] [9858738](https://support.google.com/googleplay/android-developer/answer/9858738) · [3] [13821247](https://support.google.com/googleplay/android-developer/answer/13821247), [17161464](https://support.google.com/googleplay/android-developer/answer/17161464) · [5] [16954621](https://support.google.com/googleplay/android-developer/answer/16954621) · [6] [15582165](https://support.google.com/googleplay/android-developer/answer/15582165) · [7] [9867159](https://support.google.com/googleplay/android-developer/answer/9867159) · [8] [9893335](https://support.google.com/googleplay/android-developer/answer/9893335), [17122218](https://support.google.com/googleplay/android-developer/answer/17122218) · [10] [14151465](https://support.google.com/googleplay/android-developer/answer/14151465), [guide du forum](https://support.google.com/googleplay/android-developer/community-guide/255621488/everything-about-the-12-testers-requirement), [témoignage](https://support.google.com/googleplay/android-developer/thread/478267883/verified-organization-app-still-forced-into-personal-closed-testing) · [11] [10841920](https://support.google.com/googleplay/android-developer/answer/10841920), [13628312](https://support.google.com/googleplay/android-developer/answer/13628312), [10840893](https://support.google.com/googleplay/android-developer/answer/10840893) · [13] [6112435](https://support.google.com/googleplay/android-developer/answer/6112435) · [15] [13634885](https://support.google.com/googleplay/android-developer/answer/13634885) · [21] [10787469](https://support.google.com/googleplay/android-developer/answer/10787469) · [22] [10144311](https://support.google.com/googleplay/android-developer/answer/10144311), [9859455](https://support.google.com/googleplay/android-developer/answer/9859455) · [23] [13327111](https://support.google.com/googleplay/android-developer/answer/13327111) · [24] [18977446](https://support.google.com/googleplay/android-developer/answer/18977446)
- **[Extrait] Autres** [9] [Firebase](https://firebase.google.com/docs/android/play-data-disclosure) · [25] [Décret 2015-79](https://www.artci.ci/wp-content/uploads/2024/05/decret_2015_79.pdf), [cabinet Praxis](https://www.praxis-fwa.com/insights/cote-divoire-personal-data-artci-declaration-authorisation-loi-2013-450) · [26] [Recueil ARTCI](https://renovation.artci.ci/wp-content/uploads/2024/05/RECUEIL-DE-TEXTES-RELATIFS-AUX-TELECOMMUNICATIONS-TIC-ET-A-LA-POSTE-PARTIE-LEGISLATIVE-version-du-02062022.pdf), [copie Lexterra](https://lexterra.ci/data/civil/Data_perso/2013-06-19_Loi_2013-450_Protection_donn%C3%A9es_personnelles.pdf) · [27] [AIP, 29 novembre 2026](https://www.aip.ci/cote-divoire-aip-donnees-personnelles-lartci-passe-a-la-phase-des-controles-de-terrain-en-janvier-2027/)

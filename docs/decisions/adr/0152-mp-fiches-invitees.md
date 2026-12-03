# ADR-0152 — Ouvrir une sélection de notions en invité
<!-- index
titre: Fiches de révision en invité
statut: Proposé
date: 2026-12-03
problematique: Comment partager un entraînement et mesurer son parcours avant inscription ?
-->

**Chantier** [Fiches invitées](../../chantiers/mp-fiches-invitees/prd.md) · **Date** 2026-12-03 · **Statut** Proposé

## 1. Contexte

Les parcours scolaires existants dépendent de l'acteur connecté et des règles de niveau et d'abonnement. Une campagne vidéo désigne une notion publiée et une invitation WhatsApp susceptible de changer.

## 2. Moteurs de décision

Publier une sélection révocable, conserver une seule source pédagogique, mesurer une visite anonyme et préserver la signification des résultats scolaires.

## 3. Options envisagées

Ouvrir globalement la leçon étendrait le périmètre au catalogue scolaire. Copier la fiche et son corrigé créerait deux versions à maintenir. Une entrée publique dédiée permet de borner exactement le contenu accessible.

## 4. Décision

Une campagne désigne une notion, un groupe WhatsApp et une activation publique. Une même leçon peut alimenter plusieurs liens vers des notions différentes. La fiche a deux modes. Le mode invité passe par une campagne, sans compte. Le mode standard est l’entrée depuis « Plus » : il suit les règles actuelles du catalogue (niveau, série, abonnement), avec l’inscription et la connexion normales, sans réglage propre au pilote. La liste et ses routes appliquent ces règles côté serveur. L'entrée invitée vérifie la campagne, sa leçon et la notion publiées à chaque accès. Le formulaire et la correction réutilisent la logique pédagogique existante. Une empreinte détecte les modifications intervenues pendant l'essai. La consultation publique ne crée ni session élève authentifiée ni copie scolaire.

### Adresse de publication et destination WhatsApp

L’identifiant interne de campagne reste stable. La route canonique `/r/:slug` est accessible via un alias sur `lnclass.com` constitué d’un seul segment. L’équipe peut accepter le prochain alias disponible de la série `r1`, `r2` ou réserver un alias personnalisé pendant la préparation. Normaliser les alias en minuscules, accepter lettres ASCII, chiffres et tirets, refuser les chemins réservés et toute collision avec un alias existant. Garantir l’unicité en base et préserver les paramètres d’attribution lors de la résolution. Un alias publié reste réservé à sa campagne, y compris si celle-ci est fermée.

Les alias à la racine sont résolus par la **dernière route** de l’application, qui ne répond que si l’alias existe en base : une route de l’application gagne toujours, et un chemin inconnu reste une page introuvable. La liste des chemins réservés est tirée des routes (premier segment de chaque route : `login`, `student`, `teacher`, `i`, `r`, `teams`, `blog`…) ; un test de garde échoue si une route ajoutée n’y figure pas, si bien qu’aucun alias ne peut être créé sur un chemin de l’application. Ce test ne lit pas la base de production : avant d’ajouter un premier segment de route, on vérifie par une requête qu’aucun alias publié ne l’utilise. L’alias affiche la fiche sans redirection, ce qui garde `src` et la campagne pour l’attribution.

Chaque campagne possède une destination WhatsApp modifiable par l’équipe. Tous les boutons et documents utilisent un lien d’action Lnclass qui résout la destination à chaque clic, avec redirection temporaire non mise en cache. Valider côté serveur une invitation HTTPS vers `chat.whatsapp.com` et garder la destination active si la nouvelle valeur est invalide. Le changement prend effet après enregistrement, sans recréer la campagne ni l’alias. Les événements gardent l’identifiant de la destination effectivement servie pour préserver l’historique des clics par groupe.

### Mesure du parcours

La mesure s’étend au [journal analytics de Develop](0151-journal-evenements-analytics.md) et à son écran AARRR. Étendre la liste fermée des noms et propriétés, ainsi que le contrôle en base. Les faits invités n’alimentent ni l’activation scolaire ni les notes. Garder l’attribution de premier contact existante et conserver sur chaque parcours la source, la campagne et la publication de la visite courante. Utiliser les conventions `src` / campagne d’Analytics, avec une correspondance documentée si les liens sont diffusés avec des paramètres UTM.

| Événement | Signal et dédoublonnage |
|---|---|
| `revision_sheet_opened` | Première présentation de la notion pour cette visite. Ignorer les préchargements. |
| `notion_practice_started` | Première interaction sur une réponse, avec repli sur une soumission exploitable si le signal navigateur manque. Une fois par tentative. |
| `notion_practice_completed` | Correction produite après un envoi exploitable. Une fois par tentative. |
| `revision_contact_submitted` | Demande enregistrée après la correction. Réessayer une demande ne la compte pas deux fois. |
| `revision_pdf_requested` | Ouverture de la fiche à imprimer ou téléchargement servi, selon la remise retenue. |
| `whatsapp_group_clicked` | Redirection demandée depuis la fiche, le résultat ou le PDF. Enregistrer l’emplacement et l’identifiant de destination. |

`visit_landed`, écrit par le concern d’arrivée sur toute page publique, reste la seule mesure d’arrivée. `revision_sheet_opened` est une étape du parcours, écrite une fois par parcours (clé `sheet:<parcours>`) : le rapport ne l’additionne jamais à `visit_landed`, et lit les visites d’une campagne en filtrant `visit_landed` sur la page de la fiche. Réutiliser l’identifiant visiteur signé du journal. Ajouter un identifiant de parcours émis par le serveur et un identifiant de tentative pour relier les actions, y compris un nouvel essai depuis un même parcours. Un retour WhatsApp se compte à partir d’un lien attribué au groupe lorsqu’un même visiteur, déjà passé par une autre fiche, termine le nouvel entraînement. Un lien partagé ne transmet aucun identifiant visiteur ou contact.

Le registre de contacts reste distinct du journal. Le numéro est normalisé à dix chiffres pour la Côte d’Ivoire, puis consultable par l’équipe Lnclass seule (décision du porteur, 2026-12-03). Les événements portent des références de parcours et de publication, sans numéro, réponse ni lien d’invitation. La fiche est remise en page web imprimable, que le navigateur enregistre en PDF : rien à produire ni à tenir à jour, elle suit toujours la notion ; la vidéo annonce « ta fiche à imprimer ou à enregistrer en PDF ». `revision_pdf_requested` compte l’ouverture de cette page. Utiliser un lien Lnclass stable, dont le serveur résout l’URL d’invitation WhatsApp préconfigurée.

## 5. Conséquences

Une campagne peut changer de groupe sans republier la vidéo. Les événements permettent de distinguer les visiteurs et les tentatives. Un changement de navigateur ou de téléphone peut créer un nouveau visiteur. Un clic vers WhatsApp mesure une sortie de Lnclass.

## 6. Notes d'implémentation

Limiter les soumissions publiques par adresse avec `rate_limit`, comme la connexion : 30 corrections par minute et 5 demandes de fiche par heure ; au-delà, 429 « Trop de tentatives », le corrigé déjà obtenu reste affiché. Vérifier à nouveau l’état éditorial avant chaque accès et contrôler les jetons de parcours côté serveur. Un échec du journal est signalé et le geste pédagogique reste disponible, selon l’ADR du journal. Assurer le dédoublonnage en base pour les écritures concurrentes. Les réponses, numéros et invitations privées n'ont pas leur place dans les paramètres analytiques.

## 7. Vérification

Tester avec une session invitée, un contenu retiré, un doublon et une empreinte périmée. Vérifier que les restrictions du parcours scolaire restent en vigueur.

# ADR-0153 : Accès et cycle de vie des séances de révision
<!-- index
titre: Accès et cycle de vie des séances de révision
statut: Proposé
problematique: Figer les rendus à une échéance commune et isoler les accès.
-->

| | |
|---|---|
| **Statut** | Proposé |
| **Date** | 2026-12-07 |
| **Chantier** | [Salle de révision](../../chantiers/salle-de-revision/prd.md) |

## Contexte

Lnclass réunit des membres dans un espace permanent. L’accès à cet espace, la participation à une séance et la lecture des rendus doivent être vérifiés séparément. L’échéance commune s’applique même si le traitement de clôture est retardé.

## Accès et responsabilités

Réutiliser les comptes et affectations Lnclass. L’accès à Ma classe est calculé à partir de l’inscription de l’élève ou de l’affectation du professeur à la classe de l’établissement. L’accès à une salle privée est porté par une adhésion liée à cette salle. Une participation rattache une personne autorisée à une séance.

| Action | Autorisation |
|---|---|
| Publier un sujet ou programmer une séance | Membre autorisé de la salle. La publication de la séance est immédiate. |
| Modifier les consignes ou publier le corrigé | Organisateur ou correcteur désigné pour la séance. Le professeur invité peut organiser et corriger dans sa salle. |
| Publier une annonce dans Ma classe | Professeur affecté à la classe. |
| Créer une invitation privée et retirer un membre | Créateur ou admin de la salle privée. |
| Modérer la Récré | Professeur affecté dans Ma classe, créateur ou admin dans la salle privée, équipe Lnclass sur signalement. |
| Voir les réponses des autres | Après clôture, participants encore autorisés à la séance et correcteurs habilités. Les notes et appréciations individuelles sont accessibles à leur destinataire et au correcteur. |

Les invitations sont limitées à la salle privée visée. Le lien ou code élève exige un compte Lnclass. Le lien enseignant individuel, à usage unique pour l’activation, crée un accès invité distinct d’un compte enseignant Lnclass. Cet accès est limité à la salle, expire à la date prévue et peut être révoqué. Après révocation ou retrait, refuser les lectures et écritures suivantes, y compris celles effectuées depuis un écran déjà ouvert. Les contrôles s’appliquent côté serveur aux sujets, messages, pièces jointes, rendus, corrections et événements diffusés.

## Portée des invitations au lot A

- Un élève d’une classe hors pilote peut rejoindre une salle privée avec une invitation valide. La création de salles et l’accès à Ma classe conservent le ciblage du pilote.
- Le créateur nomme les admins parmi les membres. Les admins peuvent gérer les invitations et retirer les membres. Un membre retiré ne peut pas se réinscrire avec un lien de la salle.
- Les invitations expirent au bout de sept jours et les codes ne sont stockés que sous forme d’empreinte. L’élève se connecte avec son compte, puis confirme son adhésion. Un enseignant confirme une fois et reçoit un accès navigateur borné à la salle et à l’échéance de l’invitation. La révocation invalide cet accès au prochain chargement. La simple consultation d’un lien ne l’active pas.

## Séance et rendus

- La salle est permanente. Une séance contient un sujet, des consignes, un début et une fin. Réutiliser les formats d’exercices et les mécanismes de correction Lnclass. Figer la version des questions et de leur correction au démarrage, pour que chaque participant compose sur la même version.
- Le serveur détermine l’état à partir des horaires. Dans l’intervalle compris entre le début inclus et la fin exclue, les participants peuvent répondre. Une arrivée tardive utilise l’heure de fin commune.
- Les écritures et la clôture se coordonnent au niveau de la séance. Une mise à jour acceptée avant l’échéance est incluse dans le rendu. Une tentative tardive est refusée même si le traitement de clôture différé n’a pas encore tourné. Les tentatives répétées sont idempotentes et une ancienne version ne remplace pas une plus récente.
- La clôture automatique fige les rendus une seule fois. Si un traitement différé est utilisé, les lectures et écritures restent alignées sur l’heure effective de clôture. L’affichage des réponses des autres s’ouvre après la clôture. La publication du corrigé manuel a son propre état.
- La Récré de la salle passe en lecture seule tant qu’une composition y est en cours. Les réponses peuvent cibler un message ou un sujet. Prévoir trois secondes entre deux messages d’un même auteur et des actions de modération attribuées à leur auteur.

## Sorties d’écran et reprise

Utiliser les changements de visibilité du navigateur comme signal. Ignorer les sorties de moins de deux secondes, le rechargement et l’ouverture autorisée d’un document ou lien du sujet. Traiter séparément le réseau. Au retour, afficher un rappel et resynchroniser avec le serveur. Les réponses reçues restent disponibles. La V1 n’utilise aucun blocage lié à la visibilité.

L’interface distingue brouillon sur l’appareil et réponse reçue. En cas de reconnexion après l’heure de fin, afficher le rendu retenu à l’échéance. Le mode surveillé inspiré de Composa relève d’un futur usage d’évaluation.

**Choix techniques proposés.** Fixer des contrôles serveur à chaque opération, un figement de la version du sujet au démarrage et une clôture idempotente. Les points d’intégration exacts restent à confirmer dans le code de Lnclass.

**Référence d’inspiration.** Archive navigateur Composa, composants ComposerPage, DetailSallePage, SalleElevePage et Recre. Les règles serveur de Composa ne sont pas incluses dans l’archive.

## Conséquences et vérification

Le figement rend les rendus comparables, au prix de conserver une version de sujet par séance. Vérifier les changements de droits, les écritures de part et d’autre de l’échéance, la reprise réseau et la répétition de la clôture. Réexaminer le moteur d’évaluation existant et les sources Prépare interro et Prépare devoirs au Lot 0.

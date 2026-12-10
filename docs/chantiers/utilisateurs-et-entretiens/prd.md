# PRD — Utilisateurs et entretiens

> Les specs sont figées ici. Toute évolution après la phase 3 se fait par modification explicite de ce fichier, pas par improvisation dans le code.

## 1. Contexte

L'équipe veut appeler chaque semaine de vrais utilisateurs pour des entretiens et connaître leur usage personne par personne, temps passé compris ([memo](memo.md)). On ajoute au Cockpit un onglet « Utilisateurs » (liste filtrable, fiche, suivi d'entretien, « 10 personnes à appeler cette semaine ») réservé à l'équipe, et on mesure le temps passé par un battement du navigateur, agrégé en secondes par personne et par jour.

## 2. Acteurs et permissions

| Acteur | Peut | Ne peut pas |
|---|---|---|
| Team (tous rôles d'équipe) | Lire la liste, les filtres, la fiche, les numéros en clair (élèves compris) ; contacter ; marquer « contacté », « entretien fait » ; écrire des notes | Modifier le profil d'une personne depuis cet écran |
| Teacher | Envoyer ses battements (son propre temps passé) | Ouvrir l'onglet, la fiche ou le suivi : **404** |
| SchoolStaff (direction) | Envoyer ses battements | Ouvrir l'onglet, la fiche ou le suivi : **404** |
| Student | Envoyer ses battements | Ouvrir l'onglet, la fiche ou le suivi : **404** |
| Visiteur (non connecté) | — | Envoyer un battement (refusé, rien n'est écrit) ; ouvrir l'onglet (renvoyé à la connexion) |
| Parent | — (pas de compte) | — |

Règles d'autorisation : lecture et suivi = `Policies::Analytics::ReadCockpitPolicy` (équipe seule, 404 sinon, comme tous les onglets du Cockpit). Battement = `Policies::Analytics::RecordPresencePolicy` (élève, enseignant, direction connectés ; l'équipe et le visiteur sont refusés).

## 3. Parcours utilisateur

### Chemin nominal

1. Un équipier ouvre le Cockpit et choisit l'onglet « Utilisateurs » (`/teams/dashboard/users`). L'onglet « Élèves » est ouvert par défaut.
2. En tête : la carte « 10 personnes à appeler cette semaine » (au plus 4 gros utilisateurs, 3 nouveaux, 3 décrocheurs, mélangés), chacune avec nom, rôle, pourquoi elle est tirée et un lien vers sa fiche.
3. Il filtre (établissement, puis classe ; segment ; application installée) ; la liste de 50 lignes se met à jour (formulaire GET, adresse partageable).
4. Il ouvre la fiche d'une personne : chiffres, 30 dernières actions datées, suivi d'entretien.
5. Il touche « Appeler » (lien `tel:`) ou « WhatsApp » (lien `wa.me` avec l'invitation pré-rédigée), puis « Marquer contacté ».
6. Après l'entretien, il touche « Entretien fait » et écrit ses notes, puis « Enregistrer ».
7. Côté élève, enseignant ou direction : rien ne change à l'écran ; toutes les 60 s, si l'onglet est visible et qu'il a touché l'écran ou le clavier dans la dernière minute, le navigateur envoie un battement ; le serveur ajoute 60 s au total du jour.

### Chemins alternatifs et erreurs

| Situation | Comportement attendu |
|---|---|
| Compte hors équipe ouvre `/teams/dashboard/users` ou une fiche | 404 |
| Filtre forgé (tableau, valeur inconnue, établissement inexistant) | Ignoré : la liste revient au défaut de ce filtre |
| Aucun résultat | « Personne ne correspond à ces filtres » + « Effacer les filtres » |
| Fiche d'une personne inconnue, anonymisée ou de l'équipe | 404 |
| Personne sans numéro | « — », pas de boutons « Appeler » / « WhatsApp » |
| Notes > 2 000 caractères | 422, message « 2 000 caractères au plus », le texte saisi reste dans le champ |
| Lecture en échec (base) | Le partial d'erreur du Cockpit prend la place de la liste ; en-tête et onglets restent (500) |
| Battement d'un visiteur | 401, rien n'est écrit |
| Battement d'un compte de l'équipe | 204, rien n'est écrit |
| Battement d'un autre site (`Sec-Fetch-Site: cross-site`) | 403, rien n'est écrit |
| Deux battements à moins de 50 s (deux onglets) | Le second ne compte pas |
| Total du jour à 24 h | Plafonné, rien n'est ajouté |
| Hors ligne | Le battement échoue côté navigateur sans message ; rien n'est compté |
| Plus de 3 battements par minute pour un compte | 429 |

## 4. Critères d'acceptation

```gherkin
Fonctionnalité: Onglet Utilisateurs du Cockpit

  Scénario: l'équipe voit la liste des élèves avec leurs numéros
    Étant donné un compte de l'équipe
    Et un élève « Awa Koné » au numéro 0701020304, classe 3ème A du Lycée X, inscrit le 1er déc.
    Quand l'équipier ouvre l'onglet Utilisateurs
    Alors il voit l'onglet « Élèves » ouvert
    Et une ligne « Awa Koné » avec « 07 01 02 03 04 », « Lycée X · 3ème A » et « 1 déc. »

  Scénario: un enseignant, une direction et un élève n'ont pas accès
    Étant donné un compte enseignant, un compte direction et un compte élève
    Quand chacun ouvre /teams/dashboard/users ou la fiche d'une personne
    Alors chacun reçoit une page introuvable (404)

  Scénario: l'onglet Utilisateurs apparaît dans la barre du Cockpit
    Quand l'équipier ouvre n'importe quel onglet du Cockpit
    Alors la barre d'onglets contient « Utilisateurs »
    Et sur la page Utilisateurs cet onglet porte aria-current="page"

  Scénario: les onglets Enseignants et Directions
    Étant donné un enseignant rattaché à deux établissements et une direction
    Quand l'équipier ouvre l'onglet « Enseignants »
    Alors l'enseignant apparaît une seule fois, avec son établissement principal suivi de « + 1 »
    Et la direction n'apparaît que sous l'onglet « Directions »

  Scénario: les comptes anonymisés et de l'équipe ne sont pas listés
    Étant donné un élève anonymisé et un compte de l'équipe
    Alors aucun des deux n'apparaît dans aucun onglet

  Scénario: filtrer par établissement puis par classe
    Étant donné deux élèves du Lycée X (3ème A et 4ème B) et un élève du Collège Y
    Quand l'équipier filtre sur Lycée X
    Alors il voit les deux élèves du Lycée X seulement
    Quand il filtre aussi sur 3ème A
    Alors il ne voit que l'élève de 3ème A

  Scénario: un élève de deux classes n'apparaît qu'une fois
    Étant donné un élève dans deux classes en cours, 3ème A (principale) et Club Maths
    Alors il apparaît une seule fois, avec « 3ème A »
    Et il apparaît quand on filtre sur Club Maths

  Scénario: filtrer par segment
    Étant donné aujourd'hui le 10 déc.
    Et un élève inscrit le 5 déc. (nouveau)
    Et un élève avec 12 jours actifs sur les 30 derniers jours (gros utilisateur)
    Et un élève dont le dernier jour actif est le 20 nov. (inactif depuis 14 j)
    Et un élève inscrit le 1er nov. sans aucune trace (jamais activé)
    Et un élève actif le 8 déc. (actif)
    Quand l'équipier choisit chaque segment
    Alors il ne voit que l'élève correspondant (le gros utilisateur, actif récemment, apparaît aussi sous « actifs »)

  Scénario: filtrer par application installée
    Étant donné un élève qui a ouvert l'application Android et un élève qui ne l'a jamais ouverte
    Quand l'équipier filtre « Application installée : oui »
    Alors il ne voit que le premier, avec « Android » dans la colonne Application

  Scénario: un filtre forgé est ignoré
    Quand l'équipier ouvre la liste avec segment[]=x et school=inconnu
    Alors la liste s'affiche sans filtre et sans erreur

  Scénario: aucun résultat
    Quand aucun élève ne correspond aux filtres
    Alors il voit « Personne ne correspond à ces filtres » et le lien « Effacer les filtres »

  Scénario: colonnes de chiffres
    Étant donné un élève avec 3 exercices terminés, 4 jours actifs sur 30 jours, 1 800 s de temps passé sur 7 jours et 5 400 s sur 30 jours, venu de la source « whatsapp »
    Alors sa ligne affiche « 3 », « 4 », « 30 min », « 1 h 30 » et « whatsapp »

  Scénario: temps passé non encore mesuré
    Étant donné qu'aucun battement n'a jamais été enregistré pour personne
    Alors les colonnes de temps passé affichent « — »

  Scénario: pagination
    Étant donné 51 élèves
    Alors la première page en montre 50 et un lien « Page suivante »
    Et la page 2 montre le 51e

  Scénario: 10 personnes à appeler cette semaine
    Étant donné 10 gros utilisateurs, 10 nouveaux et 10 décrocheurs avec un numéro
    Et un gros utilisateur déjà interviewé et un nouveau sans numéro
    Quand l'équipier ouvre l'onglet Utilisateurs deux fois dans la même semaine
    Alors il voit 10 personnes : 4 gros utilisateurs, 3 nouveaux, 3 décrocheurs
    Et la même liste les deux fois
    Et ni la personne interviewée ni la personne sans numéro

  Scénario: moins de 10 candidats
    Étant donné 2 candidats seulement
    Alors la carte en montre 2 et dit « 2 personnes seulement cette semaine »

  Scénario: la fiche d'une personne
    Étant donné un élève avec 35 faits dans son journal d'usage
    Quand l'équipier ouvre sa fiche
    Alors il voit ses chiffres (jours actifs, exercices terminés, temps passé 7 j et 30 j)
    Et les 30 faits les plus récents, datés, le plus récent d'abord, en français (« A terminé un exercice »)
    Et aucun identifiant ni propriété brute du journal

  Scénario: contacter par appel ou WhatsApp
    Étant donné un élève « Awa » au numéro 0701020304
    Alors la fiche porte un lien « Appeler » vers tel:+2250701020304
    Et un lien « WhatsApp » vers https://wa.me/2250701020304?text= suivi de l'invitation pré-rédigée, qui contient « Awa » et « Lnclass »

  Scénario: suivi d'entretien
    Quand l'équipier touche « Marquer contacté »
    Alors la fiche affiche « Contacté le 10 déc. » et son nom en dernier modificateur
    Quand il touche « Entretien fait » et enregistre des notes
    Alors la fiche affiche « Entretien fait le 10 déc. » et les notes
    Et la liste affiche le badge « Entretien fait » sur la ligne

  Scénario: notes trop longues
    Quand l'équipier enregistre 2 001 caractères de notes
    Alors il reçoit le message « 2 000 caractères au plus »
    Et rien n'est enregistré

  Scénario: un enseignant ne peut pas écrire le suivi
    Quand un enseignant envoie la mise à jour du suivi d'une personne
    Alors il reçoit 404 et rien n'est enregistré

  Fonctionnalité: Mesure du temps passé

  Scénario: un battement ajoute 60 secondes au jour
    Étant donné un élève connecté
    Quand il envoie un battement à 10 h 00
    Alors son total du jour vaut 60 s

  Scénario: deux onglets ne doublent pas le temps
    Quand l'élève envoie un battement à 10 h 00 et un autre à 10 h 00 min 30 s
    Alors son total du jour vaut 60 s
    Quand il en envoie un à 10 h 01
    Alors son total du jour vaut 120 s

  Scénario: plafond de 24 heures
    Étant donné un total du jour de 86 400 s
    Quand l'élève envoie un battement
    Alors le total reste 86 400 s

  Scénario: refus
    Quand un visiteur envoie un battement, il reçoit 401
    Quand un compte de l'équipe en envoie un, il reçoit 204 et rien n'est écrit
    Quand un appel vient d'un autre site, il reçoit 403 et rien n'est écrit

  Scénario: rien d'autre n'est gardé
    Quand un élève envoie un battement avec un corps contenant une adresse de page
    Alors seule la ligne (personne, jour, secondes, heure du dernier battement) existe
    Et aucune adresse n'est écrite nulle part

  Scénario: le navigateur n'envoie que si l'onglet est visible et la personne active
    Étant donné un élève connecté sur son accueil
    Quand il n'a pas interagi depuis plus de 60 s, ou que l'onglet est caché
    Alors aucun battement n'est envoyé
    Quand il touche l'écran puis que 60 s passent, onglet visible
    Alors un battement est envoyé

  Scénario: l'effacement d'un compte efface le temps passé et le suivi
    Étant donné un élève avec du temps passé et un suivi d'entretien
    Quand son compte est anonymisé
    Alors son temps passé et son suivi d'entretien sont supprimés

  Scénario: purge à 90 jours
    Étant donné une ligne de temps passé vieille de 91 jours et une de 89 jours
    Quand la purge quotidienne tourne
    Alors seule la ligne de 89 jours reste
```

## 5. Modélisation préliminaire

| Couche | Éléments prévus |
|---|---|
| Domaine (`analytics`) | Entités `UserUsage` (une ligne de la liste), `UserSegments` (règles des segments), `UserInterview` (suivi, notes ≤ 2 000), `CallList` (tirage stable de la semaine), `UserActivityLabel` (faits du journal → libellés) ; ports `UserUsageReadPort`, `PresencePort`, `UserInterviewPort` ; policy `RecordPresencePolicy` ; use cases `RecordPresence`, `ListUsers`, `BuildCallList`, `ShowUser`, `RecordInterviewStep` |
| Infrastructure | Migrations `analytics_daily_presences`, `analytics_user_interviews` ; `Orm::AnalyticsDailyPresence`, `Orm::AnalyticsUserInterview` ; `Repositories::Analytics::PresenceRepository`, `UserUsageReadRepository`, `UserInterviewRepository` ; `Queries::Analytics::UserUsageQuery` ; `UsageDataEraser` étendu ; `Analytics::PurgePresencesJob` |
| Delivery | `POST /analytics/presence` (`Analytics::PresencesController`) ; `GET /teams/dashboard/users`, `GET /teams/dashboard/users/:id`, `PATCH /teams/dashboard/users/:id/interview` (`Teams::Cockpit::UsersController`, `Teams::Cockpit::UserInterviewsController`) |
| UI | `teams/cockpit/users/index`, `show`, partials ; onglet dans `teams/cockpit/_tabs` ; contrôleur Stimulus `presence` posé sur le `<body>` des comptes mesurés |

## 6. Décisions rattachées

- ADR-XXXX-temps-passe-et-suivi-des-entretiens — battement du navigateur, table du temps passé par jour, table du suivi d'entretien, conservation et effacement. Complète ADR-0049 (aucun outil tiers, mesure servie par l'application) et ADR-0154 (faits du navigateur).
- UDR-XXXX-onglet-utilisateurs-du-cockpit — liste, filtres, fiche, suivi, « 10 à appeler ». Complète UDR-0201 (Cockpit de l'équipe) : huitième onglet.
- UDR-0175 : la ligne « visites d'un écran et temps passé » de « Non mesuré » devient « visites d'un écran » (le temps passé est mesuré, par personne, dans l'onglet Utilisateurs) — amendement porté par le Lot A.

## 7. Mesures

| Métrique | Avant | Cible | Après |
|---|---|---|---|
| Requêtes SQL pour rendre une page de la liste | — | ≤ 12 | |
| Temps de la page liste (jeu de test, 200 élèves) | — | < 500 ms | |
| Requêtes par battement | — | 1 écriture | |

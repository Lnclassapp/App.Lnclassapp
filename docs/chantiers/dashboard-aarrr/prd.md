# PRD — Tableau de bord AARRR : un écran de pilotage unique, nourri par un journal d'événements

> Les specs sont figées ici. Toute évolution après la phase 3 se fait par modification explicite de ce fichier, pas par improvisation dans le code.

## 1. Contexte

L'équipe pilote sur deux écrans qui se recouvrent (Pilotage, Croissance) et reconstruits à la lecture ; rien de ce qui n'est pas une ligne métier n'est mesuré ([memo](memo.md), [inventaire](inventaire.md)). On pose un journal d'événements côté serveur, écrit par les use cases, sans donnée personnelle, et un écran AARRR unique qui remplace les deux anciens. L'écran est réservé à l'équipe (la version direction est retirée par le porteur le 2026-12-02).

## 2. Acteurs et permissions

| Acteur | Peut | Ne peut pas |
|---|---|---|
| Team (équipe) | Voir l'écran AARRR complet, tous établissements, filtrer par période, établissement, classe, population (élèves / enseignants) ; voir le Revenu | — |
| SchoolStaff (direction), Teacher, Student, Parent | — | Ouvrir l'écran (refus = page introuvable, comme les écrans équipe existants) |

Règle d'autorisation : celle des écrans équipe existants (Pilotage et Croissance), reprise telle quelle.

## 3. Parcours utilisateur

### Chemin nominal (équipe)

1. Depuis la navigation équipe, ouvrir « Tableau de bord » (l'ancien Pilotage et l'ancienne Croissance redirigent ici).
2. Par défaut : 30 jours, tous établissements, élèves.
3. Lire les cinq tuiles : Acquisition, Activation, Rétention, Parrainage, Revenu. Chaque tuile : chiffre principal, variation contre la période précédente de même durée, phrase d'une ligne.
4. Lire l'entonnoir élèves : visites → inscrits → 1re notion lue → 1er exercice terminé → actifs de J8 à J14 (au moins un jour entre J8 et J14 après l'inscription) → carte activée. Toucher une marche ouvre sa ventilation par classe.
5. Lire les cohortes de rétention ; choisir le pas : « chaque jour J1→J30 », « chaque semaine S1→S12 », ou « Jn au choix ».
6. Lire le tableau par établissement (inscrits, activés, actifs 7 j, k, revenu), trié par actifs.
7. Changer un filtre : seule la zone de contenu se recharge.

### Chemins alternatifs et erreurs

| Situation | Comportement attendu |
|---|---|
| Période sans aucune donnée | Tuiles à « — » avec « Pas encore de données sur cette période » ; aucun 0 % |
| Cohorte pas encore arrivée à Jn | Cellule vide (pas 0 %) |
| Événement sans historique (ouverture de notification, installation, invitation ouverte) avant la mise en service | La tuile ou la ligne affiche « mesuré depuis le <date> » |
| Élève, enseignant, direction ou parent ouvre l'adresse | Page introuvable (404) |
| Écriture du journal en échec pendant un geste métier | Le geste réussit ; l'échec est tracé dans les journaux applicatifs et compté |
| Calcul des agrégats en retard | L'écran affiche « Chiffres arrêtés au <date heure> » |
| Paramètre de période inconnu | Retombe sur 30 jours |

## 4. Critères d'acceptation

```gherkin
# Journal (Lot 0 / Lot A)
Étant donné un élève qui termine un exercice avec la médaille Argent en 6 minutes
Quand la séance est clôturée
Alors un seul événement exercise_completed existe pour cette séance
Et il porte le rôle, l'établissement, la classe, la médaille « silver » et la durée 360
Et il ne contient ni nom, ni numéro de téléphone, ni texte de réponse

Étant donné une copie hors ligne synchronisée deux fois
Quand la séance est clôturée deux fois
Alors un seul événement exercise_completed existe pour cette séance

Étant donné un élève qui lit une notion puis répond à trois questions le même jour d'Abidjan
Alors un seul événement active_day existe pour lui ce jour-là

Étant donné un élève qui se connecte sans lire ni répondre
Alors aucun événement active_day n'est écrit pour lui ce jour-là

Étant donné que l'écriture du journal lève une erreur
Quand un élève s'inscrit
Alors l'inscription réussit
Et l'échec est journalisé avec le nom de l'événement

# Attribution (Lot B)
Étant donné un visiteur arrivé avec ?src=whatsapp sur une page publique
Quand il s'inscrit 10 jours plus tard depuis le même navigateur
Alors son inscription est attribuée à la source « whatsapp »

Étant donné un visiteur arrivé avec ?src=whatsapp puis revenu avec ?src=facebook
Quand il s'inscrit
Alors son inscription est attribuée à « whatsapp » (premier contact)

Étant donné un visiteur arrivé il y a 200 jours et revenu il y a 10 jours
Alors son cookie d'origine expire 400 jours après la visite d'il y a 10 jours
Et il garde la source de la première visite

Étant donné un navigateur sans cookie d'origine
Quand il s'inscrit
Alors son inscription est attribuée à « direct »

Étant donné un cookie d'origine modifié à la main
Alors il est ignoré et l'inscription est attribuée à « direct »

# Activation (Lot C)
Étant donné un élève inscrit le 1er à 23 h 50 heure d'Abidjan qui termine un exercice le 8 à 23 h 00
Alors il compte comme activé (sous 7 jours)

Étant donné un enseignant qui donne son premier devoir et 5 élèves distincts le terminent sous 14 jours de cette assignation
Alors il compte comme enseignant activé
Et avec 4 élèves il ne compte pas

# Rétention (Lot F)
Étant donné une cohorte de 10 élèves inscrits le même jour dont 3 sont actifs à J7
Quand l'équipe choisit le pas « Jn au choix » avec n = 7
Alors la cellule J7 de cette cohorte affiche 30 % et « 3 sur 10 »
Et une cohorte de moins de 7 jours a une cellule J7 vide

# Revenu (Lots E et F)
Étant donné deux cartes de 10 000 XOF activées en mars et une annulée en avril
Alors le revenu de mars vaut 20 000 XOF (mois d'activation) et celui d'avril vaut −10 000 XOF

Étant donné un élève inscrit le 1er, actif le 5 seulement
Alors il n'est pas « Actifs de J8 à J14 »
Étant donné un élève inscrit le 1er, actif le 9
Alors il est « Actifs de J8 à J14 »

Étant donné un enseignant dont la 2e assignation est suivie par 5 élèves mais la 1re par 2
Alors il n'est pas activé (première assignation seulement)

# Accès (Lot F)
Étant donné un enseignant, une direction, un élève ou un parent connecté
Quand il ouvre le tableau AARRR
Alors il reçoit une page introuvable

# Remplacement (Lot G)
Étant donné un membre de l'équipe
Quand il ouvre l'ancienne adresse de Pilotage ou de Croissance
Alors il est redirigé vers le tableau AARRR avec les mêmes filtres de période

# Reprise de l'historique (Lot H)
Étant donné des inscriptions, lectures et séances antérieures à la mise en service
Quand la reprise est lancée deux fois
Alors chaque fait historique a exactement un événement, marqué comme repris
```

## 5. Modélisation préliminaire

| Couche | Éléments prévus |
|---|---|
| Domaine | Contexte borné **`analytics`** (nouveau, ADR) : entité événement (nom parmi 21, propriétés autorisées par nom), port d'écriture du journal, port de lecture des agrégats  ; définitions AARRR (actif, activé, k, revenu) en Ruby pur |
| Infrastructure | Table du journal (append-only, clé d'unicité), table d'agrégats quotidiens ; repository du journal ; queries AARRR lisant les agrégats ; job nocturne d'agrégation ; tâche de reprise |
| Delivery | Un contrôleur équipe ; redirections des anciennes routes ; collecte des visites publiques étendue ; deux points d'entrée légers pour les événements nés côté navigateur (installation, clic de notification) |
| UI | Un écran équipe, filtres, 5 tuiles, entonnoir, cohortes, tableau ; ajout au service worker (clic de notification) et au script d'installation |

## 6. Décisions rattachées

- ADR-XXXX-journal-evenements-analytics — journal d'événements serveur, contexte `analytics`, agrégats quotidiens
- ADR-XXXX-attribution-premier-contact — origine de la première visite gardée (cookie signé au plafond navigateur, puis sur le compte)
- UDR-XXXX-tableau-de-bord-aarrr — écran AARRR de l'équipe

## 7. Mesures

| Métrique | Avant | Cible | Après |
|---|---|---|---|
| Écrans d'analyse équipe | 2 (Pilotage, Croissance) | 1 | |
| Événements stockés | 0 (reconstruits) | 21 types | |
| Temps serveur de l'écran, 90 jours, tous établissements (p95) | non mesuré | ≤ 400 ms | |
| Requêtes SQL par rendu de l'écran | non mesuré | ≤ 15 | |
| Coût d'écriture d'un événement dans le geste métier | — | 1 INSERT, ≤ 3 ms | |
| Durée de l'agrégation nocturne (1 jour) | — | ≤ 60 s | |
| Conservation du journal brut | — | sans limite (décision du porteur) | |
| Fenêtre d'attribution d'une visite | 30 min | premier contact, cookie 400 j renouvelé, puis sans limite sur le compte | |


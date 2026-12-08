# PRD — Pilotage produit (brouillon)

> **Brouillon de phase 2.** Les critères d'acceptation sont posés pour la vague 1 (cockpit, rétention, entonnoir enseignant, établissements, événements P1). Les vagues 2 et 3 (fonctionnalités, contenus, support et santé, accueils des quatre rôles) ont leurs maquettes et leurs décisions, pas encore leurs critères. Il ne se fige qu'après les réponses du porteur à `journal.md` § À trancher.

## 1. Contexte

Voir [`memo.md`](memo.md), [`inventaire.md`](inventaire.md), [`evenements.md`](evenements.md) et [`tableaux-de-bord.md`](tableaux-de-bord.md). Maquettes : [`maquettes/`](maquettes/index.html).

## 2. Acteurs et permissions

| Acteur | Peut | Ne peut pas |
|---|---|---|
| Team (tout sous-rôle) | Ouvrir le Cockpit et tous ses onglets, filtrer par semaine, population, niveau, source, établissement | Voir un nom, un numéro ou un identifiant d'élève dans ces écrans |
| SchoolStaff (direction) | Voir sur son accueil l'adoption de **ses** enseignants (devoir donné cette semaine) | Ouvrir le Cockpit (page introuvable) ; voir l'activité d'un autre établissement |
| Teacher | Voir son « À faire aujourd'hui » et sa liste de démarrage | Ouvrir le Cockpit |
| Student | — (son accueil change, rien n'est affiché sur sa mesure) | Ouvrir le Cockpit |
| Parent | — | — |

## 3. Parcours utilisateur

### Chemin nominal (équipe, lundi matin)

1. Accueil équipe → carte « pouls de la semaine » → Cockpit.
2. Lire la North Star de la semaine close, sa croissance contre S-1, son objectif, la courbe sur 12 semaines.
3. Lire les 4 leviers ; « Ce qui a bougé » ouvre l'onglet qui l'explique (Rétention, Entonnoirs, Établissements).
4. Rétention : choisir Élèves ou Enseignants, découper par niveau, source ou établissement.
5. Établissements : trier par risque, « Prochain geste » ouvre la fiche CRM.

### Chemins alternatifs et erreurs

| Situation | Comportement attendu |
|---|---|
| Semaine sans exercice terminé | « — » et « Pas encore de données sur cette semaine », jamais 0 % |
| Cumul nocturne en retard | « Chiffres arrêtés au <date heure> » (règle AARRR conservée) |
| Semaine de vacances | Barre et cellule grisées, libellé « vacances » ; exclue de la croissance moyenne |
| Événement mis en service après le début de la période | « mesuré depuis le <date> » sur la carte |
| Direction, enseignant, élève qui ouvre une adresse du Cockpit | Page introuvable (404) |
| Paramètre de semaine inconnu | Retombe sur la dernière semaine close |

## 4. Critères d'acceptation (vague 1)

```gherkin
# North Star
Étant donné 3 élèves qui terminent chacun un exercice entre le lundi 30 nov. et le dimanche 6 déc. (Abidjan), dont l'un deux fois
Quand l'équipe ouvre le Cockpit sur cette semaine
Alors la North Star vaut 3

Étant donné un élève qui termine un exercice le dimanche 6 déc. à 23 h 59 heure d'Abidjan
Alors il compte dans la semaine du 30 nov., pas dans la suivante

Étant donné 120 élèves apprenants la semaine S-1 et 132 la semaine S
Alors la croissance affichée est « +10,0 % vs S-1 »

Étant donné une semaine sans aucun exercice terminé
Alors la North Star affiche « — » et aucune croissance

# Enseignants actifs
Étant donné un enseignant qui ne donne aucun devoir mais ouvre le suivi d'un devoir de sa classe le mardi
Alors un événement followup_viewed est écrit, sans nom ni numéro
Et il compte comme enseignant actif de la semaine

Étant donné un enseignant qui ouvre trois fois le même suivi le même jour
Alors un seul événement followup_viewed existe pour ce suivi ce jour-là

Étant donné un enseignant qui touche « Relancer les 8 sur WhatsApp »
Alors un événement reminder_sent est écrit avec count = 8
Et il est redirigé vers WhatsApp avec le message prêt

# Rétention
Étant donné une cohorte d'élèves inscrits la semaine du 2 nov. qui n'a pas encore atteint S+6
Alors la cellule S+6 de cette cohorte est vide (et non « 0 % »)

Étant donné la population « Enseignants »
Alors un enseignant est actif une semaine s'il a donné un devoir, consulté un suivi ou envoyé une relance

# Entonnoir enseignant
Étant donné un enseignant inscrit qui choisit ses classes, partage le lien, puis voit 5 élèves s'inscrire
Alors il franchit les étapes 1 à 5 de l'entonnoir avec la date de chacune
Et il n'est pas compté à l'étape « 1er devoir donné »

# Établissements
Étant donné un établissement dont les élèves apprenants passent de 100 à 70 sur 4 semaines
Alors il est classé « À risque » avec « −30 % »

# Droits
Étant donné un membre de la direction connecté
Quand il ouvre l'adresse du Cockpit
Alors il reçoit une page introuvable

# Mineurs
Étant donné un élève qui touche « Besoin d'aide ? »
Alors aucun événement help_requested n'est écrit pour lui (tant que le porteur n'a pas tranché)

# Performance
Étant donné 10 fois le volume actuel du journal
Alors chaque onglet du Cockpit répond en moins de 400 ms (p95), cumul quotidien lu, journal brut lu pour le jour en cours seulement
```

## 5. Modélisation préliminaire

| Couche | Éléments prévus |
|---|---|
| Domaine | Nouveaux noms et propriétés dans les définitions d'événements ; use case `Analytics::RecordView` ; semaine scolaire (entité valeur : lundi–dimanche Abidjan, vacances) ; règles « enseignant actif », « classe active », « établissement à risque » |
| Infrastructure | Migration : contrainte `CHECK` des noms ; calendrier scolaire dans le référentiel ; agrégats quotidiens par fonctionnalité et par enseignant ; queries Cockpit, Rétention enseignants, Entonnoir enseignant, Santé des établissements |
| Delivery | Onglets sous `/teams/dashboard` (adresse gelée) ; routes « enregistrer puis rediriger » pour WhatsApp |
| UI | Cockpit et onglets (UDR à écrire), accueils des 4 rôles (UDR par rôle, après le porteur) |

## 6. Décisions rattachées

- **ADR à écrire** (`XXXX-evenements-d-usage-v2`) : amendement de l'ADR-0151 §4.3 (nouveaux noms, `RecordView`, routes de redirection, `active_day` enseignant, agrégats supplémentaires).
- **ADR à écrire** (`XXXX-mesure-de-sante-technique`) : source et stockage de la latence, des erreurs et des tâches en échec.
- **UDR à écrire** (`XXXX-cockpit-de-l-equipe`) : remplace la mise en page de l'UDR du tableau AARRR ; maquettes `equipe-*.html`.
- **UDR par rôle** (vague 3) : accueils élève, enseignant, direction, équipe ; maquettes `*-accueil.html`. L'accueil élève relève de l'UDR « écrans minimalistes, style Wave ».
- Décisions D1, D3, D5 de l'[audit du 2026-10-07](../audit-ux-roles/audit.md) : tranchées par les maquettes si le porteur les valide.

## 7. Mesures

| Métrique | Avant | Cible | Après |
|---|---|---|---|
| Questions hebdomadaires de l'équipe répondues sans requête SQL (North Star, croissance, rétention élèves et enseignants, entonnoir enseignant, établissements à risque) | 2 sur 6 | 6 sur 6 | |
| Part de l'activité enseignant mesurée (devoir, suivi, relance, partage) | 1 geste sur 4 | 4 sur 4 | |
| p95 des onglets du Cockpit | ~950 ms (somme AARRR) | < 400 ms par onglet | |

# Memo — Pilotage produit : écrans de décision, événements suivis et refonte des accueils

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | décision |
| **Ouvert le** | 2026-12-08 |
| **Branche** | `feature/pilotage-produit` (cadrage commité sur `Develop`, documentation seule) |
| **Programme** | — |

> Le slug proposé, `pilotage-equipe`, est celui d'un chantier **livré** (V4, 2026-09-28) : on ne le rouvre pas. Ce chantier part du tableau de bord AARRR (`dashboard-aarrr`, PR #740) et de son journal d'événements (ADR-0151).

---

## Le problème

L'équipe a un tableau de bord (AARRR) mais ne sait toujours pas répondre chaque semaine à trois questions : **grandit-on ?** **les élèves et les enseignants restent-ils ?** **qu'est-ce qui les fait rester ou partir ?** Le tableau actuel n'a ni métrique principale, ni croissance semaine sur semaine, ni rétention des enseignants, ni entonnoir enseignant → classe → élèves, ni usage par fonctionnalité ; il est vide sur Develop et en local faute de reprise du journal.

Le produit ne mesure pas ce que fait l'enseignant hors du devoir donné (suivre, relancer, partager le lien), ni le démarrage d'un nouvel enseignant, ni l'usage des Révisions, ni les demandes d'aide : l'activité réelle du prescripteur est sous-estimée.

Côté utilisateurs, chaque accueil (élève, enseignant, direction, équipe) montre ce qui existe au lieu de ce qu'il faut faire maintenant ([`inventaire.md`](inventaire.md) §0, T1).

## Pour qui

- **Équipe** (`team`, tous sous-rôles) : décider chaque semaine où mettre l'effort (lundi matin) ; terrain : préparer la tournée.
- **Enseignant**, **élève**, **direction** : leurs accueils (proposition d'interface) et les faits qu'on mesure sur leurs parcours.
- **Parent** : aucun écran (hors périmètre).

## Pourquoi maintenant

Le journal d'événements vient d'être livré (#740) : ajouter des faits coûte une ligne de définition et une migration de contrainte, pas une infrastructure. La bêta est ouverte : c'est maintenant qu'on lit la courbe de rétention pour savoir s'il y a un product-market fit avant d'ouvrir la vente.

## Hors périmètre

- **Tout outil de mesure tiers, tout script navigateur de mesure, toute page vue générique** (ADR-0049 en vigueur).
- **Les tableaux de bord pour la direction ou l'enseignant** au sens growth : retirés par le porteur le 2026-12-02 ; la direction reçoit seulement l'adoption de ses enseignants sur son accueil.
- **Le parent** : aucun écran.
- **La santé technique dans `analytics_events`** : autre source, autre ADR.
- **Le sondage de product-market fit auprès des élèves** (mineurs) ; auprès des enseignants : P3, chantier à part.
- **Le code** : cette session cadre ; l'exécution suit le plan, par vagues.
- **Les corrections relevées en passant** (Markdown brut dans la remédiation, « Ma classe » vide, fiche de révision à 3,3 s) : `/bugfix` et `/optimize` séparés, listés dans le journal.

## Ce que le grill a révélé

> Grill mené par la session de cadrage contre le code, les ADR et les écrans réels (session lancée par une autre session : pas de question au porteur en cours de route, décisions ouvertes dans `journal.md`).

| Question posée | Réponse | Conséquence sur le chantier |
|---|---|---|
| Le tableau AARRR vient d'être livré : un nouvel écran ne le doublonne-t-il pas ? | Si. On ne crée pas un second écran de pilotage. | Le tableau existant devient le **Cockpit** et gagne des onglets ; même adresse, même journal, mêmes agrégats. Pas de nouveau contexte borné. |
| Quelle métrique principale pour un produit à deux faces (l'enseignant prescrit, l'élève apprend, la famille paie) ? | Le geste de valeur est l'exercice terminé ; l'enseignant en est le moteur. | North Star = élèves apprenants de la semaine ; contre-mesure obligatoire = enseignants actifs. *Réversible : à trancher.* |
| Le calendrier scolaire casse-t-il la croissance hebdomadaire et les cohortes ? | Oui : vacances de Noël, de Pâques, grandes vacances. | Semaines de vacances marquées depuis un calendrier scolaire du référentiel (nouvelle donnée, Lot 0) ; comparaison à l'année précédente quand elle existe. |
| Un enseignant qui ne fait que consulter les copies est-il actif ? | Aujourd'hui non (`active_day` enseignant = devoir donné). C'est faux : suivre est le geste de valeur de l'enseignant entre deux devoirs. | Nouvel événement `followup_viewed` ; définition d'`active_day` enseignant élargie. *Réversible : à trancher.* |
| Peut-on mesurer les clics des élèves (aide, porte « Bientôt disponible », écran vide) ? | ADR-0049 : uniquement des faits métier, aucun consentement demandé ; des clics décrivent un comportement de mineur. | **Non réversible** (données de mineurs) : arrêt sur ce point. Ces événements ne sont écrits que pour les adultes tant que le porteur n'a pas tranché. |
| Comment mesurer une consultation sans script navigateur ni insertion dans le contrôleur ? | Un use case `RecordView` appelé par le contrôleur, et des routes « enregistrer puis rediriger » pour les liens WhatsApp. | Contrat à geler au Lot 0 ; amendement de l'ADR-0151. |
| Un élève dans deux classes, un enseignant dans deux établissements ? | Règle AARRR conservée : une fois au national, dans chaque classe ou école au détail. | Écran Établissements : la somme peut dépasser le total, écrit sous le tableau. |
| Quels sous-rôles de l'équipe voient quoi ? | ADR-0038 : les trois lisent les indicateurs agrégés. | Tous les onglets pour tous ; Revenu et Santé technique aussi (aucune donnée nominative). |
| Les écrans tiennent-ils 400 ms p95 ? | Seulement s'ils lisent des agrégats. | Nouveaux agrégats quotidiens par fonctionnalité et par enseignant (ADR à amender), pas de lecture du journal brut au-delà du jour courant. |
| Pourquoi l'écran AARRR est-il vide sur Develop et en local ? | Le cumul nocturne n'a pas été rejoué sur le jeu standard. | Le jeu standard rejoue `analytics:backfill` puis le cumul : condition de recette de chaque lot. |
| D'où vient la santé technique ? | Ni du journal ni d'une table : des journaux de requêtes, de `Rails.error` et de Solid Queue. | ADR séparé ; écran « Santé » en dernière vague. |

## Cas limites identifiés

- Semaine sans aucun exercice terminé : North Star « — », jamais 0 %.
- Cohorte pas encore arrivée à S+n : cellule vide ; semaine de vacances : cellule grisée « vac. ».
- Établissement sans enseignant rattaché : exclu de la santé, compté dans « sans enseignant » de l'accueil équipe.
- Enseignant qui change d'établissement en cours d'année : son activité suit l'établissement du devoir, pas l'établissement principal.
- Compte supprimé : ses événements restent sans nom (pas de clé étrangère) ; la règle d'effacement par utilisateur reste ouverte (journal de `dashboard-aarrr`).
- Relance WhatsApp ouverte mais jamais envoyée : on mesure l'intention (`reminder_sent` = ouverture du lien), écrit dans la définition.

## Questions encore ouvertes

Voir `journal.md` § À trancher : North Star, définition d'enseignant actif, événements comportementaux des élèves (bloquant), calendrier scolaire, ordre des vagues.

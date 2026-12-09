# Tableaux de bord de l'équipe — ce qu'il faut pour décider

## 1. Ce que recommande Y Combinator, et ce qu'on en retient

| Principe | Source | Ce qu'on en fait chez Lnclass |
|---|---|---|
| **Une métrique principale, mesurée chaque semaine** ; la croissance se lit en % par semaine (5 à 7 % par semaine est « bon » pendant YC, 10 % exceptionnel). Revenu d'abord ; tant qu'on ne facture pas, utilisateurs actifs. | Paul Graham, *Startup = Growth* (2012), https://paulgraham.com/growth.html | **North Star** hebdomadaire et sa croissance semaine sur semaine, en tête du cockpit. Bêta sans vente : utilisateurs actifs, pas revenu. |
| **Suivre 4 ou 5 indicateurs clés dès le lancement**, pour ne pas « voler à l'aveugle » ; se méfier des chiffres de vanité. | Tom Blomfield, *Key Startup Metrics* (YC Startup Library) ; *Consumer Startup Metrics* (Startup School) | Le cockpit tient sur un écran : North Star + 4 entrées. Les cumuls (« 196 élèves ») sortent de la tête de l'écran. |
| **Rétention par cohorte** : la courbe doit **s'aplatir** au-dessus de zéro ; la fenêtre (jour, semaine, mois) suit la fréquence naturelle d'usage. Une courbe qui tend vers 0 = pas de product-market fit, quelle que soit la croissance. | David Lieb, *How to Improve Cohort Retention* (Startup School) ; Gustaf Alströmer (YC), cité par Mixpanel, *Chasing product-market fit* | Cohortes **hebdomadaires** (rythme scolaire : devoirs à la semaine), **élèves et enseignants séparés**, courbe + tableau. Semaines de vacances marquées. |
| **Choisir sa métrique et fixer un objectif chiffré** ; la revoir chaque semaine en équipe. | Adora Cheung, *How to Set KPIs and Goals* (Startup School) | Chaque carte du cockpit porte son objectif de la semaine et son écart. |
| **Le PMF se voit dans l'usage répété du geste de valeur**, pas dans les inscriptions. | Michael Seibel / Startup School, cours sur le product-market fit | Geste de valeur élève = **exercice terminé** ; enseignant = **devoir donné ou suivi**. |

> **Limite de la session** : `ycombinator.com` et `paulgraham.com` ne sont pas joignables depuis l'environnement de la session ; les références ci-dessus sont citées par leur titre, leur auteur et leur adresse canonique, et leur contenu a été recoupé par des résumés secondaires (recherche web). À relire à la source avant de figer le PRD.
> Le test de Sean Ellis (« très déçu sans le produit » ≥ 40 %) n'est **pas** une recommandation YC ; il est proposé en P3 pour les enseignants seulement (adultes).

## 2. La North Star proposée

> **Élèves apprenants de la semaine** : élèves distincts qui ont **terminé au moins un exercice** entre lundi 0 h et dimanche 24 h (heure d'Abidjan).

Pourquoi : c'est le geste de valeur (l'élève apprend), il agrège l'acquisition (il faut des élèves), l'activation (il faut un exercice) et la rétention (chaque semaine) ; il est déjà mesuré (`exercise_completed`). Contre-mesure obligatoire : **enseignants actifs de la semaine** (devoir donné, suivi consulté ou relance), parce que la classe vit par l'enseignant. Alternative écartée pour l'instant : « classes actives » (moins sensible, l'établissement n'est pas encore payeur). *Décision réversible, voir `journal.md`.*

Entrées (les 4 leviers) : **nouveaux élèves activés** (1er exercice terminé sous 7 jours), **rétention S+1 des élèves**, **enseignants actifs**, **classes actives** (≥ 5 élèves apprenants dans la semaine).

## 3. Les écrans, par priorité, et la décision que chacun permet

| # | Écran | Question à laquelle il répond | Décision qu'il permet | Données | Maquette |
|---|---|---|---|---|---|
| **1** | **Cockpit de la semaine** | Le produit grandit-il cette semaine, et par quel levier ? | Où l'équipe met ses efforts la semaine suivante (acquisition, activation, enseignants, contenu) | existant (agrégats) + objectifs | `equipe-cockpit.html` |
| **2** | **Rétention par cohorte** (élèves / enseignants) | La courbe s'aplatit-elle ? Les cohortes récentes font-elles mieux que les anciennes ? | Avons-nous un PMF, et sur quel segment (niveau, source, établissement) ; continuer d'acquérir ou réparer la rétention d'abord | existant (élèves) ; enseignants : `followup_viewed` | `equipe-retention.html` |
| **3** | **Entonnoir enseignant → classe → élèves → 1er exercice** | Où les nouvelles classes cassent-elles ? En combien de jours ? | Quelle étape du démarrage enseignant corriger d'abord ; quel canal d'arrivée privilégier | `onboarding_step`, `class_link_shared`, `school_joined` + existant | `equipe-entonnoir.html` |
| **4** | **Santé des établissements** | Quels établissements grandissent, lesquels décrochent ? | Tournée terrain de la semaine (sous-rôle terrain), relance d'une direction, renouvellement | existant (par école) + tendance 4 semaines | `equipe-etablissements.html` |
| **5** | **Usage par fonctionnalité** | Quelles fonctions sont utilisées, par qui, et retiennent-elles ? | Construire, améliorer ou retirer (Révisions, hors-ligne, annonces, fiches, portes factices) | nouveaux événements P2 | `equipe-fonctionnalites.html` |
| 6 | Contenus | Quelles leçons et quels exercices sont faits, abandonnés, ratés ? Quels trous dans le programme ? | Quoi écrire ou corriger dans les leçons | `question_attempts`, `exercise_abandoned`, catalogue | `equipe-contenus.html` |
| 7 | Support et modération | Qu'est-ce qui bloque les utilisateurs aujourd'hui ? | Quoi traiter maintenant, quel écran réparer | signalements, suppressions, adhésions, codes oubliés, `help_requested` | `equipe-support-sante.html` |
| 8 | Santé technique | L'application est-elle rapide et fiable sur un Android en 3G ? | Quel écran optimiser, quelle tâche réparer | ADR à écrire (§4 de `evenements.md`) | `equipe-support-sante.html` |
| 9 | Revenu (après la bêta) | Combien de cartes, par quel point relais, quelle conversion ? | Prix, points relais | existant (Caisse) | dans le cockpit |
| 10 | Accueil équipe | Qu'ai-je à faire maintenant ? | Traiter la boîte « À traiter » | agrège 1, 7 | `equipe-accueil.html` |

**Pourquoi ces cinq d'abord** : 1 et 2 répondent à la seule question de YC qui compte avant tout le reste (grandit-on, et les utilisateurs restent-ils ?) ; 3 et 4 visent le moteur réel de Lnclass — l'enseignant et l'établissement amènent les élèves ; 5 dit où investir le temps de construction. Contenus, support et santé viennent ensuite parce qu'ils expliquent un chiffre du cockpit plutôt qu'ils ne le donnent.

## 4. Règles d'affichage communes

- Semaine scolaire lundi–dimanche, heure d'Abidjan ; semaines de **vacances scolaires** grisées (calendrier à poser dans le référentiel).
- Chaque chiffre : valeur, écart à la semaine précédente (%), écart à l'objectif ; jamais « 0 % » pour « pas de données » (« — »).
- Filtres qui s'appliquent seuls (sans bouton « Appliquer »), adresse partageable.
- 390 px d'abord : une carte par ligne, tableaux défilants horizontalement, pas de graphique illisible.
- Aucune bibliothèque de graphiques (ADR-0051, budget JS) : barres et courbes en SVG serveur.
- Lecture des agrégats quotidiens ; ≤ 400 ms p95 (ADR-0151).
- Réservé à l'équipe ; ni direction, ni enseignant (décision du porteur du 2026-12-02).

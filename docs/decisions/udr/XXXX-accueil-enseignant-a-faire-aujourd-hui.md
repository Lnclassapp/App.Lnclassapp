# UDR-XXXX : Accueil enseignant — « À faire aujourd'hui », liste de démarrage, une seule couleur de marque
<!-- index
titre: Accueil enseignant : « À faire aujourd'hui » et liste de démarrage
statut: Accepté
adr-lie: [XXXX](../adr/XXXX-evenements-d-usage-v2.md)
problematique: l'accueil enseignant dit « 40/40 élèves en retard » sans geste, ne guide pas le premier usage et porte un bandeau orange qui se lit comme l'urgence
-->

| | |
|---|---|
| **Statut** | Accepté (décision D5 de l'audit du 2026-10-07 appliquée selon l'option prudente du journal : plus de filet ni de bandeau orange ; les points de « À trancher » restent au porteur) |
| **Date** | 2026-12-09 |
| **Chantier** | `docs/chantiers/pilotage-produit` (vague 3, lot I) |
| **ADR lié** | ADR-XXXX (événements d'usage v2), ADR-0101 |
| **Amende** | UDR-0193 §2 (deux sections s'ajoutent en tête) et §3 « Mes classes » (valeur de droite, fond du sigle) ; UDR-0188 §3.1 (même liste) ; UDR-0134 §3.1 (couleur du rôle : l'exception orange du 2026-10-24 est levée) ; UDR-0078 amendement du 2026-10-07 (l'invite « Installer » passe après la première classe active) |
| **S'appuie sur** | UDR-0194 (remédiation en classe, sans bouton), UDR-0188 §3.6 (relance WhatsApp par lien prérempli) |
| **Remplacé par** | — |

---

## 1. Contexte

Audit du 2026-10-07 (§2, « Accueil ») et du 2026-11-26 : le suivi quotidien est relégué et sans action ; un enseignant dont 40 élèves sur 40 sont en retard lit un chiffre, pas un geste ; le premier usage n'est pas guidé (classe vide sans code ni partage, états vides sans action) ; le bandeau orange (`bg-teacher`) se lit comme l'ambre d'urgence (D5). L'entonnoir mesuré par le Cockpit (UDR cockpit, onglet Entonnoirs) dit où l'enseignant décroche avant sa première classe active : il faut que l'accueil l'y mène.

Maquette de référence : `docs/chantiers/pilotage-produit/maquettes/enseignant-accueil.html`.

## 2. Décision

1. **« À faire aujourd'hui » ouvre l'accueil** : jusqu'à trois gestes d'une touche, un par classe, le plus urgent d'abord. « 40/40 élèves en retard » devient « Relancer 8 élèves de 2nde C » avec le bouton WhatsApp.
2. **Un nouvel enseignant voit d'abord une liste de démarrage** de quatre étapes (« Lancez votre première classe »), qui disparaît d'elle-même au premier devoir donné.
3. **D5 : une seule couleur de marque.** Le bandeau de l'accueil et le filet du haut passent au bleu de marque ; l'orange n'est plus la couleur d'un rôle. L'ambre reste réservé au retard et à l'inactivité.
4. **L'accueil ne dit que ce qui se fait** : chaque ligne d'« À faire » est un lien ou un bouton ; aucune ligne n'est un chiffre seul.

Pourquoi une liste plate de trois et non un tableau de bord : le public voit l'accueil sur téléphone entre deux cours ; la règle 8 d'UDR-0173 (3 puis « Voir plus (n) ») s'applique à l'enseignant comme à l'élève (UDR-0193).

## 3. Règles d'implémentation

> Contrat d'exécution. Skill `ecrans-wave` ; composants `shared/screens/_group` et `_row`.

### 3.1 Structure (390 px d'abord)

Ordre dans `#teacher_home` (`HOME_SECTIONS[:teacher]` devient `today, classrooms, courses, announcements, history` ; la carte de démarrage n'est pas une section, elle précède) :

```
header (bandeau)                         bg-brand, texte on-brand : ROLE_FILLS/ROLE_INKS[:teacher] = ceux de l'élève (D5)
section#teacher_home_getting_started     liste de démarrage (§3.3) — seulement tant que le 1er devoir n'est pas donné
section#teacher_home_today               « À faire aujourd'hui · 3 » (§3.2) — masquée sans geste
section#teacher_home_classrooms          « Mes classes · 14 » (§3.4)
section#teacher_home_courses             fiches de cours (inchangé)
announcements, history                   inchangés (UDR-0193)
```

- **Titres** : « À faire aujourd'hui · n » est **visible à toutes les largeurs** (`text-sm font-medium text-mute`, n = tous les gestes, pas seulement les trois affichés) ; « Mes classes · n » et les autres suivent UDR-0193 (`sr-only` sous lg, visibles dès lg). Aucun « Bonjour » ni prénom n'est ajouté : le `h1` reste `sr-only`.
- **D5** : la couleur du rôle se choisit à un seul endroit (UDR-0134 §3.1) : `NavigationHelper::ROLE_FILLS[:teacher]` devient `"bg-brand"` et `ROLE_INKS[:teacher]` celui de l'élève. Tous les consommateurs du helper suivent d'un coup : bandeau de l'accueil, filet de 4 px de `shared/navigation/_header`, barres de progression, segments d'étape et panneau gauche de l'inscription (vérifier le contraste du texte du panneau, thèmes clair et sombre). La hauteur du bandeau enseignant (`min-h-33`) devient celle de l'élève. Aucune vue n'écrit `bg-teacher` (garde existante). **Hors périmètre de ce lot** : le logo baobab sur orange (`BrandHelper::LOGOS[:teacher]`), le ton `teacher` de la pastille de rôle et des avatars, le ton `gold` de la catégorie « Lettres » (voir « À trancher »).

### 3.2 « À faire aujourd'hui » (`classroom/teacher_homes/_today`)

`shared/screens/group` (`id: "teacher_home_today"`, `total:` = nombre de gestes) ; une ligne `shared/screens/row` par geste (`id: "today_<kind>_<classroom public_id>"`) ; 3 lignes puis « Voir plus (n) » (`reveal`, aucune requête). **Une classe porte au plus un geste** : le premier vrai dans l'ordre des genres ci-dessous. Tri global : genre, puis ampleur décroissante.

| Genre | Condition (règle du domaine, constantes en tête du fichier, réversibles) | Titre / détail | Action |
|---|---|---|---|
| `chase` | Une assignation échue (échéance avant aujourd'hui, jour d'Abidjan), au moins 1 élève présent n'a pas rendu ; on retient la plus ancienne. Écartée aujourd'hui si un `reminder_sent` existe déjà pour elle aujourd'hui. | « Relancer 8 élèves de 2nde C » · « « Compter les syllabes de vers » · échu jeudi » (au-delà de 7 jours : « échu le 3 déc. ») ; pastille ronde `bg-warning-soft text-warning` portant 8 | bouton `secondary` « WhatsApp », `min-h-tap` (la maquette dessine 40 px : 48 px est la règle) ; `button_to` POST `classroom_assignment_reminder_path`, qui enregistre `reminder_sent` puis redirige vers `wa.me` prérempli (UDR-0188 §3.6) |
| `remediate` | Sur le devoir échu le plus récent de la classe, la question la moins réussie l'est à 50 % au plus, sur au moins 4 réponses, et `RemediationPick` a un exercice (ADR-0101). Écartée dès que l'enseignant a ouvert le suivi de ce devoir après son échéance (`followup_viewed` portant son `assignment_id`). | « Revoir la question 4 avec la Tle D » · « 1 élève sur 2 se trompe · exercice de remédiation prêt » ; pastille `bg-tint-pink` « Q4 » | lien « Préparer » vers le suivi du devoir, ancre de la remédiation (UDR-0194 : la remédiation se lit en classe, **aucun bouton « Donner »**) |
| `assign_next` | La classe a au moins un élève présent, aucune assignation active, et son dernier devoir date de 7 jours ou plus (7 jours aussi chez la direction). | « Donner le prochain devoir à la 3ème » · « dernier devoir il y a 9 jours » ; pastille `bg-tint-indigo` portant le niveau court (« 3e ») | lien « Choisir » vers le catalogue du niveau de la classe (chemin d'assignation existant, UDR-0069) |

Une classe sans aucun devoir n'est pas un geste d'`assign_next` : elle relève de la liste de démarrage. Les valeurs « 8 élèves », « 1 sur 2 » viennent du domaine, jamais d'un calcul de vue. Lecture **en direct** (aucun cache supérieur à 60 s : un geste fait doit disparaître au rechargement) et en un nombre de requêtes fixe quel que soit le nombre de classes (≤ 14 requêtes, test de comptage).

### 3.3 Liste de démarrage (`classroom/teacher_homes/_getting_started`)

`section#teacher_home_getting_started`, carte blanche `rounded-card` : titre `h2` « Lancez votre première classe » (`text-lg font-medium`), `p.text-sm.text-mute` « 2 étapes sur 4 », puis `ul` de quatre lignes (`row` sans icône ; pastille d'état à gauche, jamais la couleur seule) :

| # | Étape | Faite quand | Pastille | Action |
|---|---|---|---|---|
| 1 | Choisir vos classes | au moins une classe déclarée | « Fait » (`ui_badge tone: :success`) | non faite : « Choisir » → `teacher_classrooms_path` |
| 2 | Partager le lien de la classe sur WhatsApp | un `class_link_shared` de l'enseignant, tout canal | « Fait » | non faite : « Partager » → la route de partage WhatsApp existante (enregistre puis redirige) |
| 3 | 5 élèves inscrits | 5 élèves distincts dans l'ensemble de ses classes | « Fait », ou `2 / 5` (`ui_badge tone: :brand`) | « QR code » → fenêtre du QR de la classe (affiche `class_link_shared` canal `qr`), détail « Affichez le QR code en classe » |
| 4 | Donner un premier devoir | un `assignment_created` de l'enseignant | « Fait », ou « À faire » (`brand`) | « Choisir » → catalogue du niveau de sa classe |

- **Visibilité** : tant que l'enseignant n'a donné aucun devoir. Dès l'étape 4 faite, la carte disparaît pour de bon (état calculé des faits, aucun drapeau ni bouton « Masquer »). Elle reste visible quelles que soient les étapes 2 et 3.
- **Sans classe** (étape 1 non faite) : cette carte **remplace** `_add_classroom_card` (une seule porte vers la déclaration des classes) ; la carte « Choisissez vos matières » reste pour un enseignant sans matière.
- **Invite « Installer »** (UDR-0078 amendée) : elle n'est rendue qu'après la première **classe active** de l'enseignant (définition du Cockpit : 5 élèves distincts ont terminé un exercice dans une même classe), jamais pendant le démarrage.

### 3.4 « Mes classes » (amendement d'UDR-0193)

Lignes inchangées (sigle, nom, tri par urgence, 3 puis « Voir plus (n) », « + Ajouter une classe » en dernière ligne). Changements :
- **Sigle** : fond `bg-tint-*` en rotation (`CourseLevelTints`, UDR-0188 §3.2), jamais `bg-warning-soft` : l'ambre n'est plus un fond de sigle (UDR-0193 l'y mettait pour toutes les classes).
- **Détail** : « 12 rendus sur 41 · 40 élèves » (devoirs de la semaine : somme des copies rendues sur somme des attendus, même fenêtre que « Historique ») ; une barre `ui_progress` (piste `bg-line`, remplissage `bg-brand`) sous le titre ; sans devoir cette semaine : « 40 élèves », sans barre. Jamais de pourcentage, jamais de médaille, jamais de texte orange.
- **Valeur à droite** : le chevron `chevron-right` (`text-mute`) remplace « L/N élèves en retard », qui devient le geste `chase` de §3.2.

### 3.5 États obligatoires

- **Vide** : « À faire aujourd'hui » **absente** sans geste (règle 2, jamais « rien à faire ») ; liste de démarrage absente après le premier devoir ; « Mes classes » sans classe cède sa place à la liste de démarrage.
- **Chargement** : tout est rendu avec la page (aucun frame supplémentaire) ; l'Historique et les annonces gardent leur comportement.
- **Erreur** : si la query de « À faire aujourd'hui » échoue, l'erreur est rapportée (`Rails.error.report`) et la section est remplacée par `ui_error_state` « Ta liste du jour ne s'est pas chargée. Réessayer » (lien vers l'accueil) ; les autres sections s'affichent. Le bouton WhatsApp reste un POST : sans réseau, Turbo affiche l'échec par le gestionnaire d'erreur commun, l'adresse ne change pas.
- **Succès** : la route de relance redirige vers WhatsApp (nouvel onglet) ; au retour l'accueil ne montre plus ce geste (`reminder_sent` du jour).

### 3.6 Jetons, Turbo, accessibilité

- **Jetons** : `bg-brand`, `text-on-brand`, `bg-mist`, `bg-white`, `bg-line`, `bg-warning-soft`, `text-warning` (pastille de retard seulement), `bg-tint-*`, `text-brand-strong`, `text-ink`, `text-mute` ; aucun hex, `style=`, `dark:`, valeur arbitraire ; graisse 500 au plus dans le code ajouté.
- **Comportement** : pages complètes et liens ; seul « Voir plus (n) » utilise Stimulus (`reveal`, existant) ; un seul `button_to` (la relance). Aucun Turbo Frame ajouté.
- **Accessibilité** : lignes ≥ 48 px, toute la ligne cliquable ; le nombre de la pastille ronde est répété en texte dans le titre (« Relancer 8 élèves ») ; les pastilles d'étape disent « Fait » ou « À faire » en mots ; « Voir plus (n) » est annoncé (`role=status`) ; ordre de tabulation : démarrage → À faire → Mes classes ; 390 px d'abord, vérifié à 1440 px, clair et sombre.

### 3.7 Ce que l'écran remplace

La valeur « L/N élèves en retard » de chaque classe (devenue un geste), la carte « Ajoutez vos classes » (sans classe), le bandeau et le filet orange, l'invite « Installer » affichée avant la première classe active.

### 3.8 Ce qui est mesuré

Aucun nouvel événement : `reminder_sent` (relances depuis l'accueil, avec `assignment_id` et `count`), `assignment_created` (genre `assign_next`), `followup_viewed` (genre `remediate`), `class_link_shared` canaux `whatsapp` et `qr`, `class_created`, `school_joined` (étapes de la liste). Les quatre étapes sont celles de l'Entonnoir enseignant du Cockpit : le taux de passage de chaque étape se lit là, il n'y a pas de second compteur. Succès du lot : la part des nouveaux enseignants qui atteignent 5 élèves puis un premier devoir sous 14 jours monte (garde-fou de l'objectif hebdomadaire, journal) ; la part des enseignants avec un devoir échu qui relancent le jour même monte.

## 4. Conséquences

- L'accueil enseignant a deux sections de plus en tête, mais jamais vides : ce qu'on ajoute en retire un autre (le carrousel, la carte « Ajoutez vos classes », la valeur de retard).
- L'orange n'est plus une couleur de rôle dans le shell : toute nouvelle vue enseignant utilise `brand` ; l'ambre reste le retard.
- Toute nouvelle ligne d'« À faire aujourd'hui » est un geste avec un verbe, une classe et une fin ; un chiffre sans geste n'y entre pas.

## 5. À trancher (porteur)

- **Pourcentage ou « N sur M » pour le taux de rendu** : la maquette écrit « 29 % des devoirs rendus » ; UDR-0164 (direction) fait lire « N devoirs rendus sur M » et UDR-0166 interdit « % » comme mesure d'un élève à l'écran enseignant. Appliqué : « N sur M » ici aussi, pour une seule façon de lire dans les trois rôles.
- **« Donner » une remédiation** (maquette) : UDR-0194 interdit le bouton (« aucun bouton dans la remédiation, décisions du porteur »). Appliqué : « Préparer » ouvre la remédiation. Si le porteur veut assigner la remédiation d'un tap, c'est une nouvelle décision (événement `remediation_assigned`, ADR-XXXX §4.2).
- **Seuils de « À faire aujourd'hui »** : 7 jours sans devoir, question à 50 % de réussite au plus sur 4 réponses, un geste par classe. À relire avec les premiers chiffres.
- **Étendue de D5** : l'exception orange d'UDR-0134 §3.1 (porteur, 2026-10-24, « choix B ») est levée pour tout ce que porte le helper de couleur de rôle ; restent orange le logo baobab, la pastille de rôle et les avatars `teacher`, et l'or de « Lettres » (l'audit les vise aussi) : un lot de suivi les traiterait.
- **Salutation « Bonjour, Serge »** (maquette) : non ajoutée, UDR enseignant §3.3 (« ni Bonjour ni prénom »).

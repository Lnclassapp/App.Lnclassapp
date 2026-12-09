# Journal — Pilotage produit

> Rempli **pendant** le chantier, pas reconstitué à la fin.

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-12-08 | Nouveau slug `pilotage-produit` au lieu de `pilotage-equipe` | `pilotage-equipe` est un chantier livré (V4) | non |
| 2026-12-08 | Périmètre étendu à tous les rôles (élève, enseignant, direction, équipe, invité) ; tableaux de bord réservés à l'équipe | Demande du porteur transmise par la session d'orchestration | non |
| 2026-12-08 | Le tableau AARRR devient le Cockpit, même adresse, même journal ; pas de second écran | Éviter deux écrans de pilotage (leçon de Pilotage + Croissance) | à venir (UDR) |
| 2026-12-08 | Relevé de l'équipe en local (`bin/jeu-standard`, compte de développement fictif) | Staging exige le code à six chiffres ; la production n'a pas été ouverte | non |
| 2026-12-09 | **Comportement des élèves suivi pour tous les élèves** (option a) : `help_requested`, `feature_interest`, `empty_state_seen`, `correction_opened`, `exercise_abandoned` avec l'identifiant interne de l'élève | Décision du porteur, non réversible ; garde-fous : écrit par le serveur, aucun tiers, aucun texte libre, aucune IP ni appareil, mêmes règles que les faits d'apprentissage | oui (ADR « événements d'usage v2 », amende ADR-0049 et ADR-0151) |
| 2026-12-09 | Vacances scolaires : dates saisies par le porteur dans un écran du référentiel (équipe) | Décision du porteur | à venir (Lot 0) |
| 2026-12-09 | Ordre des vagues de `plan.md` validé (V1 → V4) | Décision du porteur | non |
| 2026-12-09 | Les 3 corrections hors chantier sont lancées tout de suite (Markdown de la remédiation, « Ma classe » vide, fiche de révision lente), une PR chacune | Demande du porteur | non |
| 2026-12-09 | Les événements P1 sont avancés avant le reste de la vague 1 (Lot E1) | Demande du porteur ; ils remplissent le journal dès maintenant, les écrans viendront le lire | oui (même ADR) |
| 2026-12-09 | `followup_viewed` porte `assignment_id` (devoir seulement, jamais l'élève) : Lot E3 | Décision du porteur : l'équipe doit savoir quel devoir a été consulté ; même forme que `reminder_sent` pour croiser | oui (même ADR, §4.1) |
| 2026-12-09 | L'usage du QR du lien de classe est compté : `class_link_shared` canal `qr`, à l'ouverture de sa fenêtre (Lot E4) ; l'affiche n'y est pas | Décision du porteur ; le QR est rendu dans la page, l'ouverture est le seul geste observable ; aucune propriété ajoutée | oui (même ADR, §4.1) |

## À trancher

- [x] 2026-12-09 · pilotage-produit · Revue sécurité PR #822 (aucun bloquant) — 3 notes non appliquées : (1) la clé d'unicité de `followup_viewed` garde l'identifiant public de l'élève consulté — recommandé : la hacher ; (2) `class_link_shared` copie `kind: school` accepté de tout enseignant — recommandé : direction seule ; (3) `reminder_sent` sans limite de débit — recommandé : `rate_limit` sur les relances. Option prudente : un petit lot de suivi après fusion de #822. Appliqué par le porteur : les trois, lot E2.
- [x] 2026-12-08 · pilotage-produit · ~~Événements de comportement des élèves~~ — **tranché le 2026-12-09 par le porteur : suivis pour tous les élèves** (voir Décisions).
- [ ] 2026-12-08 · pilotage-produit · North Star — appliqué : **élèves apprenants de la semaine** (≥ 1 exercice terminé, lundi–dimanche, Abidjan) avec contre-mesure « enseignants actifs » ; autres : classes actives, exercices terminés par semaine ; recommandé : élèves apprenants.
- [ ] 2026-12-08 · pilotage-produit · Définition d'« enseignant actif » (et de son `active_day`) — appliqué : devoir donné **ou** suivi consulté **ou** relance envoyée ; autres : devoir donné seul (définition actuelle) ; recommandé : élargie. Change les chiffres passés de la rétention enseignants : à annoncer dans l'écran (« mesuré depuis le … »).
- [x] 2026-12-08 · pilotage-produit · Calendrier des vacances — **tranché le 2026-12-09 : saisi par le porteur** dans le référentiel.
- [x] 2026-12-08 · pilotage-produit · Ordre des vagues — **validé le 2026-12-09**.
- [ ] 2026-12-09 · pilotage-produit · Objectifs hebdomadaires — proposé : 4 semaines de mesure pour la ligne de base, puis **+5 % par semaine** des élèves apprenants (comparé à la semaine précédente hors vacances), avec trois garde-fous : enseignants actifs en hausse, rétention élèves à S+4 ≥ 25 %, part des nouveaux enseignants qui atteignent 5 élèves au 1er exercice sous 14 jours ≥ 30 % ; objectif saisi chaque lundi, écart affiché ; recommandé : cette proposition (PG *Startup = Growth* : 5 à 7 %/semaine ; Adora Cheung : un objectif hebdomadaire sur un seul indicateur).
- [ ] 2026-12-08 · pilotage-produit · Décisions D1 (carte « Ton prochain exercice » en tête de l'accueil élève), D3 (plus de rouge chez la direction) et D5 (fin du filet orange / violet) de l'audit du 2026-10-07 — appliqué dans les maquettes et repris par les trois UDR d'accueil de la vague 3 ; recommandé : valider les trois.

- [ ] 2026-12-09 · pilotage-produit · Lot E1 · `school_joined` : la voie « standard » (école choisie dans sa DRENA) s'écrit `via: code`, le lien d'un établissement ou d'un collègue `via: link`, une demande validée (équipe ou garant) `via: request` — appliqué ; autre : une quatrième valeur `drena` (demande une retouche de l'ADR §4.1) ; recommandé : l'état actuel. L'inscription d'un enseignant avec école (`RegisterTeacher`) n'écrit pas `school_joined` : `signup_completed` porte déjà la voie (`flow`), un fait ne s'écrit qu'une fois.
- [ ] 2026-12-09 · pilotage-produit · Lot E1 · Non écrit dans ce lot : `class_link_shared` canaux `qr` (le QR est dans une fenêtre déjà rendue, aucune consultation serveur) et `poster` (affiche : pages `posters#show`) ; `followup_viewed` pour l'équipe (l'ADR vise enseignant et direction) ; `classroom_id` sur la copie du lien (l'entrée navigateur n'envoie que le genre) — appliqué ; recommandé : écrire `poster` à l'ouverture de l'affiche au prochain lot.
- [ ] 2026-12-09 · pilotage-produit · Lot E4 · Écrit : `class_link_shared` canal `qr` (ouverture de la fenêtre QR de la classe, enseignant ou direction). Non écrit : le canal `poster` (affiche, pas dans ce lot) ; un QR de l'établissement pour la direction (aucun n'existe dans son écran : le QR de l'établissement n'est montré qu'aux élèves, non compté) ; un téléchargement ou une capture du QR (invisibles du serveur) — appliqué ; recommandé : `poster` à l'ouverture de `posters#show` au prochain lot.
- [ ] 2026-12-09 · pilotage-produit · Lot 0 · Jetons de l'UDR « cockpit » : l'UDR écrit `fill-primary` / `bg-primary/10…90`, mais le design system n'a pas de jeton `primary` (la couleur de marque est `brand`) — appliqué : `fill-brand`, `bg-brand/…` (déjà ceux de `Teams::AarrrHelper`) ; autre : ajouter un jeton `primary` ; recommandé : l'état actuel, et corriger la phrase de l'UDR à la fusion.
- [ ] 2026-12-09 · pilotage-produit · Lot 0 · Libellés : « Cockpit » remplace « Tableau de bord » dans la navigation de l'équipe seulement (clé `shared.navigation.dashboard`) ; le titre de l'écran `/teams/dashboard` reste « Tableau de bord » jusqu'au Lot A, qui le réécrit — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot 0 · Suppression de compte : le compte d'un élève supprimé perd ses lignes du journal (`analytics_events`), de l'agrégat hebdomadaire et de `analytics_student_facts` (`UsageDataEraser`, dans la transaction de `AnonymizeUser`) ; la reprise `analytics:backfill` ne ressuscite plus ni son inscription ni ses adhésions. Non couvert : les sources de la reprise qui lisent encore un élève anonymisé par d'autres tables (cartes d'abonnement, devoirs, parrainages) — appliqué ; autre : joindre `users.anonymized_at` à chaque source de la reprise ; recommandé : le faire en lot de suite si ces tables gardent des lignes d'élèves supprimés (à vérifier).
- [ ] 2026-12-09 · pilotage-produit · Lot 0 · Les enseignants et directions n'ont pas de suppression de compte par `AnonymizeUser` (élèves seulement) : l'effacement de leurs lignes d'usage n'est donc pas câblé — appliqué : rien ; recommandé : le brancher le jour où un parcours de suppression existe pour eux (l'ADR §5 vise les mineurs).
- [ ] 2026-12-09 · pilotage-produit · Lot 0 · Chiffres : séparateur de milliers et espace avant `%` sont des espaces insécables (comme `Teams::AarrrHelper`) ; la variation s'écrit « +10,0 % vs S-1 » avec une espace insécable avant `%` et le signe moins `−` — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot 0 · Ports gelés : paramètres nommés (`between(from:, to:)`, `add(holiday:)`, `remove(public_id:)` : la règle « aucune route avec `:id` numérique » impose un `public_id` à la période) ; `WeeklyActivesReadPort#series(role:, weeks:)` prend une liste de `SchoolWeek`, et `rolled_up_at` est le lendemain du dernier jour du cumul quotidien — appliqué.

### Lot A

- [ ] 2026-12-09 · pilotage-produit · Lot A · Titre : `<h1>` « Cockpit » et sous-titre « Semaine du 30 nov. · Chiffres arrêtés le … » (UDR §3.1, partial `_header` du Lot 0), et non la semaine en titre comme dans la maquette — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot A · Acquisition : `signup_completed` de la semaine, tous rôles confondus (élèves, enseignants, direction), source absente dite « Accès direct » — appliqué ; autre : élèves seuls (cohérent avec la North Star) ; recommandé : élèves seuls dès que le Lot C affiche les enseignants par canal.
- [ ] 2026-12-09 · pilotage-produit · Lot A · Lien du levier « Enseignants actifs » : `/teams/dashboard/retention?population=teachers` ; le nom du paramètre appartient au Lot B (bascule Élèves / Enseignants) — appliqué ; à aligner à la fusion de B si son paramètre diffère.
- [ ] 2026-12-09 · pilotage-produit · Lot A · « Voir plus (n) » de l'Acquisition : un `<details>` natif (aucun JavaScript, adresse inchangée) plutôt qu'une page ; « Revenu » : « — » tant qu'aucune carte n'est activée dans la semaine — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot A · Fenêtre de lecture : l'objectif, S-1 et la croissance moyenne lisent les 12 semaines closes du sélecteur ; pour les plus anciennes, S-1 peut manquer (« — ») et l'objectif attendre — appliqué ; autre : lire 12 semaines de plus avant la semaine choisie ; recommandé : l'état actuel (l'équipe regarde les dernières semaines).
- [ ] 2026-12-09 · pilotage-produit · Lot A · Rétention S+1 : cohorte = élèves inscrits la semaine S-1 (`analytics_student_facts.signed_up_on`), « retenu » = ligne d'actif élève en S ; sa variation se dit en points, les autres leviers en % contre la dernière semaine hors vacances — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot A · Fichiers hors fiche : `Entities::Analytics::{CockpitSummary,LeverMovement}`, `UseCases::Analytics::BuildCockpit` et `Policies::Analytics::ReadCockpitPolicy` (ADR-0028 impose une politique injectée à tout use case ; le contrôleur ne porte aucune règle), `test/system/teams/aarrr_dashboard_test.rb` réécrit pour le Cockpit, et les tests de l'ancien écran AARRR retirés de `dashboards_controller_test.rb` (les cadres `cohorts` et `schools` et leurs routes restent, comme leurs partials : suppression au Lot 0 de la vague 2) — appliqué.

### Lot B

- [ ] 2026-12-09 · pilotage-produit · Lot B · Colonnes du tableau : **S+1 à S+6** (maquette) et non S+1 à S+8 (UDR) — avec 8 cohortes et la semaine choisie comme borne, S+7 et S+8 ne sont atteintes que par une ou deux cohortes ; « cohorte complète » = S+6 atteinte — appliqué ; autre : S+8 ; recommandé : l'état actuel, et corriger la phrase de l'UDR à la fusion.
- [ ] 2026-12-09 · pilotage-produit · Lot B · La semaine choisie borne les données : la dernière cohorte est celle de la semaine choisie (sans cellule) et un pas est « atteint » quand sa semaine est au plus celle choisie. La maquette, elle, mesurait à la semaine suivante — appliqué ; recommandé : l'état actuel (cohérent avec le sélecteur et « semaine close »).
- [ ] 2026-12-09 · pilotage-produit · Lot B · Découpe « Niveau » : élève = niveau de sa classe d'inscription (`analytics_student_facts.classroom_id`) ; enseignant = niveau de la première classe qu'il enseigne (plus petit rang de niveau) ; « Source » = `signup_completed.source` ; « Non renseigné » pour le reste. Au plus 6 découpes affichées (les plus grandes), le nombre des autres est dit — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot B · Le sélecteur de semaine partagé (`_week_picker`, Lot 0) ne reporte pas `population` ni `split` : changer de semaine remet Élèves / Tous. Les onglets (`_tabs`) ne reportent que `week`. Un correctif demande de toucher les partials partagés — appliqué : rien ; recommandé : un champ caché par paramètre d'onglet (local `extra:` du partial) au prochain passage sur le Lot 0.
- [ ] 2026-12-09 · pilotage-produit · Lot B · Fichiers ajoutés hors fiche, tous nouveaux et propres à l'onglet : `Entities::Analytics::CohortRetention` (domaine), `Teams::Cockpit::RetentionsHelper` — appliqué.

### Lot C

- [ ] 2026-12-09 · pilotage-produit · Lot C · Entonnoir enseignant, définitions des marches : « établissement rejoint » = `school_joined` **ou** une inscription déjà rattachée à un établissement (`RegisterTeacher` n'écrit pas `school_joined`) ; « classes choisies » = `class_created` ; « 5 élèves inscrits » = 5 élèves distincts (`signup_completed` ou `classroom_joined`) dans l'ensemble de ses classes ; « classe active » = 5 élèves distincts avec un `exercise_completed` dans une même classe, le tout dans les 14 jours de son inscription ; l'ordre des dates n'est pas exigé, seule l'existence de la marche précédente — appliqué ; autre : exiger l'ordre chronologique ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot C · Le titre `<h1>` reste « Entonnoirs » (test du Lot 0, nom de l'onglet) ; la question de la maquette (« De l'enseignant au premier exercice ») passe en `<h2>` — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot C · Non faits (hors fiche) : ventilation d'une marche par source et par établissement (« toucher une marche »), et les phrases d'explication de la maquette sous les chutes (chiffres fictifs, aucune cause mesurée) — appliqué : chutes dites par le pourcentage perdu et le nombre d'enseignants ; recommandé : lot de suite si l'équipe veut la ventilation.
- [ ] 2026-12-09 · pilotage-produit · Lot C · Libellés : « Premier cours lu » (le mot « leçon » est interdit par l'UDR-0007) ; les canaux d'arrivée `standard`, `colleague`, `link` se lisent « Recherche de l'école », « Parrainage d'un collègue », « Lien d'établissement », tout autre « Autre » — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot C · Bascule Élèves : `AarrrReadPort#funnel` sur les 4 mêmes semaines ; une marche non mesurée (visites) s'affiche « — » ; la barre est rapportée à la première marche mesurée — appliqué.

### Lot D

- [ ] 2026-12-09 · pilotage-produit · Lot D · Établissements listés : ceux qui ont des élèves apprenants à S-4 ou à S, ou des enseignants actifs à S (un établissement tombé à 0 reste listé « −100 % ») ; un établissement sans aucune activité sur ces points n'apparaît pas — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot D · La comparaison S-4 → S ne saute pas les semaines de vacances (la fiche ne le demande pas ; S-1 des deltas, lui, les saute) : une rentrée juste après des vacances peut faire apparaître une baisse — appliqué ; autre : prendre S-4 hors vacances ; recommandé : le faire si l'équipe voit de faux « à risque » en janvier.
- [ ] 2026-12-09 · pilotage-produit · Lot D · « Aucun devoir depuis 14 jours » se lit dans `analytics_events` (`assignment_created`, 14 jours qui finissent le dimanche de la semaine choisie) : c'est la seule lecture du journal brut de l'onglet, faute d'agrégat par établissement pour les devoirs (UDR : « aucun onglet ne lit le journal brut ») — appliqué, requête indexée `(name, occurred_on)` ; autre : un agrégat hebdomadaire des devoirs (vague 2) ; recommandé : l'agrégat quand le volume le demande.
- [ ] 2026-12-09 · pilotage-produit · Lot D · Filtre « En baisse » = à risque ou variation négative ; « Voir plus (n) » recharge la page entière (`more=1`, adresse partageable) — appliqué. Titre de l'onglet resté « Établissements » (clé du Lot 0) plutôt que « Santé des établissements » de la maquette. « Prochain geste » : le lien « Voir la fiche » ouvre la fiche CRM sans relance pré-remplie (la maquette la prévoyait ; la route de relance n'est pas dans ce lot) — appliqué ; recommandé : pré-remplir en lot de suite.

### Revues de sécurité de la vague 1 (notes, aucun bloquant)

- [ ] 2026-12-09 · pilotage-produit · Notes des revues #832–#835, non appliquées : tests de refus enseignant, élève et visiteur propres à l'onglet Établissements ; « Voir plus » des établissements sans plafond ; test d'un canal ou d'une source hors liste affiché « Autre » (Entonnoirs, Cockpit : `default:` sur la traduction des sources) ; trois requêtes de l'entonnoir sans cache ; libellé de source libre et petits effectifs par établissement (Rétention : acceptables tant que l'écran est réservé à l'équipe). Option prudente : un lot « suites de la vague 1 » avec la couverture du train.

### Lot V1-suites

- [ ] 2026-12-09 · pilotage-produit · V1-suites · Jeu standard étalé : `users.created_at` des 1 733 élèves et 19 enseignants du jeu est étalé par `db/seeds/standard/pilotage.rb` sur les 10 dernières semaines closes (rang `r` : semaine `r % 10`, jour `(r / 10) % 7` pour les élèves, `3 r % 7` pour les enseignants) ; la reprise en fait les `signup_completed`, et un jeu déjà chargé voit ses inscriptions journalisées recalées (rejouable). L'activité venue des tables (séances, devoirs) garde ses dates réelles : pour un compte inscrit après elle, elle précède l'inscription dans le journal mais ne compte pas (les requêtes ne lisent qu'après l'inscription) ; seuls les faits écrits par le pilotage respectent l'ordre — appliqué ; autre : décaler l'activité des tables (modifie notes, échéances et empreinte du jeu) ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · V1-suites · Entonnoir enseignant du jeu : le pilotage écrit pour chaque enseignant `school_joined` (via `code`, une heure après l'inscription) et `class_created` (lendemain, au plus hier) : la reprise n'écrit ni l'un ni l'autre pour un enseignant (`class_created` repris n'a pas d'utilisateur) — appliqué ; les marches 5 et suivantes restent à 0 dans le jeu (les élèves ne s'inscrivent pas dans les 14 jours de leur enseignant).
- [ ] 2026-12-09 · pilotage-produit · V1-suites · `_bars` : les « vac. » passent du SVG à une ligne de texte HTML sous le graphique (le texte SVG serait déformé par `preserveAspectRatio="none"`), hauteur de barres `h-24` ; la constante `LABEL_AREA` disparaît — appliqué.
- [ ] 2026-12-09 · pilotage-produit · V1-suites · Plafond « Voir plus » des établissements : 200 lignes (`MAX_ROWS`), phrase « Les 200 premiers établissements sur N. Le filtre « En baisse » réduit la liste. » — appliqué ; la source du Cockpit hors liste se lit « Autre » (`default:` sur la traduction, comme l'Entonnoir).
- [ ] 2026-12-09 · pilotage-produit · V1-suites · Couverture : un fichier de test propre aux trois ports de lecture du Cockpit (`test/domain/ports/analytics/read_ports_test.rb`), en plus du test de forme générique — appliqué.
- [ ] 2026-12-09 · pilotage-produit · V1-suites · Non faits (écrits ici, comme prévu) : cache des requêtes de l'entonnoir (3 requêtes par ouverture, écran réservé à l'équipe) ; petits effectifs par établissement (acceptable tant que l'écran est interne) ; orphelins de l'ancien AARRR (Lot 0 de la vague 2).

### Vague 2 (cadrage)

- [ ] 2026-12-09 · pilotage-produit · Vague 2 · Recherche de l'accueil de l'équipe : trois liens vers les recherches existantes (comptes, établissements, leçons), pas d'index global — appliqué ; autre : un champ unique qui interroge les trois ; recommandé : l'état actuel tant que le volume ne le demande pas.
- [ ] 2026-12-09 · pilotage-produit · Vague 2 · Hors vague 2 : support et santé technique (`equipe-support-sante.html`), « Les plus faits » des Contenus, `checkout_started`, événements P3 — appliqué : vague 4 ou plus tard ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 2 · Seuils des verdicts de fonctionnalité (`FeatureVerdict`) et des exercices « à corriger » (30 % de bonnes réponses, 30 % d'abandon, 20 séances) : posés en constantes du domaine, réversibles — appliqué ; recommandé : les relire avec les premiers chiffres réels.

### Vague 3 (UDR des accueils par rôle)

- [ ] 2026-12-09 · pilotage-produit · Vague 3 · D1, D3, D5 : appliquées dans les trois UDR d'accueil (carte « Ton prochain exercice » en tête ; plus de rouge, pastilles et légende retirées de l'espace direction ; plus d'orange de rôle, via `role_fill_class`) — appliqué ; recommandé : valider les trois (la ligne D1/D3/D5 plus haut reste à cocher par le porteur).
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Élève · carte du prochain exercice : un seul bouton, le retard d'abord puis l'échéance la plus proche, « Reprendre » si la copie est commencée ; un exercice conseillé quand il n'y a aucun devoir ; accès bloqué = titre « Ta période gratuite est terminée » + « Voir l'abonnement » — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Élève · série de la semaine dans le bandeau : jour travaillé = au moins un exercice terminé (jour d'Abidjan), 5 segments, absente à zéro, remise à zéro silencieuse le lundi, aucun classement ; lue dans `exercise_sessions`, aucun événement — appliqué ; autres : objectif de 3 jours, compter un exercice commencé ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Élève · « Bonjour <prénom> » de la maquette non ajouté (UDR-0084 §3.5), pas de barre basse (la maquette en dessine une pour tous les rôles), entrée « Révisions » non ajoutée (destination non fixée), bannière « Inviter l'enseignant » gardée sur l'accueil — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Élève · QR, « Scanner » et partage WhatsApp quittent l'accueil pour « Ma classe » (une ligne « Inviter des camarades » qui ouvre la fenêtre du QR d'UDR-0182) ; la case « Inviter » quitte la grille ; la porte de « Ma classe » est le libellé de classe du bandeau — appliqué ; autre : garder la case « Inviter » dans la grille ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Enseignant · « À faire aujourd'hui » : trois genres (relancer, revoir une question, donner le prochain devoir), un geste par classe, seuils posés en constantes du domaine (devoir échu ; 50 % de réussite au plus sur 4 réponses ; 7 jours sans devoir), geste écarté après un `reminder_sent` du jour ou un `followup_viewed` du devoir — appliqué ; recommandé : relire les seuils avec les premiers chiffres réels.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Enseignant · la remédiation s'ouvre par « Préparer » (lien), pas « Donner » comme dans la maquette : UDR-0194 interdit tout bouton dans la remédiation (décision du porteur) — appliqué ; autre : assigner la remédiation d'un tap (événement `remediation_assigned`, ADR v2 §4.2) ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Enseignant · liste de démarrage en quatre étapes, disparue pour de bon au premier devoir donné (aucun bouton « Masquer »), qui remplace la carte « Ajoutez vos classes » pour un enseignant sans classe ; l'invite « Installer » attend la première classe active — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Enseignant · D5 appliquée par le helper de couleur de rôle (bandeau, filet, barres, segments, panneau d'inscription en bleu de marque) ; restent orange le logo baobab, la pastille de rôle, les avatars `teacher` et l'or de « Lettres » — appliqué ; autre : lot de suivi pour ces quatre-là ; recommandé : le faire avec la validation de D5.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Enseignant et direction · le taux de rendu s'écrit « N sur M » (UDR-0164, UDR-0166) et non « 71 % » comme dans les maquettes ; les titres de section de l'accueil enseignant restent `sr-only` sous lg sauf « À faire aujourd'hui » ; aucun « Bonjour » ajouté à l'accueil enseignant — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Direction · l'adoption se lit sur les 7 derniers jours glissants (et non « la semaine du 7 déc. » : un lundi matin dirait « 0 sur 6 ») ; « adopté » = au moins un devoir donné sur une classe de l'établissement, plus strict que « enseignant actif » du Cockpit — appliqué ; autre : aligner la direction sur la définition élargie ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Direction · D3 étendue à tout l'espace direction (plus de `signal-*`, légende supprimée, `levels/show` aligné) ; l'alerte `red_signal` est supprimée, l'alerte `idle_classrooms` (classes sans devoir depuis 7 jours, ambre) ajoutée ; « Rien à signaler » supprimé ; le fil d'activité passe dans « Établissement » — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Direction · « Lui écrire » est un lien de partage WhatsApp prérempli, sans numéro, et n'est pas mesuré (un événement `teacher_nudged` amenderait l'ADR v2 §4.1) ; « Envoyer le lien » passe par la route de partage qui écrit `class_link_shared` (`kind: school`) — appliqué ; recommandé : l'état actuel.
- [x] 2026-12-09 · pilotage-produit · Vague 3 · Direction · lot K (exécution) · le fil d'activité n'avait pas de place dans Établissement (l'UDR le disait, `schools/show` n'en portait aucun) — **appliqué : cadre différé posé dans `school_admin/schools/show`** (autorisé par l'orchestrateur), retiré de l'accueil ; autre : le garder sur l'accueil.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Direction · lot K · le pied de la carte « Établissement » disparaît avec elle : « Anciens élèves » reste atteignable, en lien sous le champ « Chercher un élève » (même lien, même id) ; « Voir l'établissement » reste dans la navigation et dans l'alerte « établissement inactif » — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Direction · lot K · « Devoirs rendus » (chiffre et lignes de niveau) = copies rendues sur copies attendues des **devoirs donnés dans les 7 jours** (élèves présents × devoirs de la fenêtre), pas le cumul de l'année ; une classe est « inactive » (alerte `idle_classrooms`) si elle a des élèves et aucun devoir donné dans la fenêtre — appliqué ; autre : cumul de l'année comme l'UDR-0074 ; recommandé : l'état actuel (le détail « ces 7 jours » le suppose).
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Direction · lot K · variation « élèves qui ont travaillé » : absente quand personne n'avait travaillé les 7 jours d'avant, « = autant que la semaine d'avant » à égalité ; détail du niveau le plus faible seulement s'il y a au moins deux niveaux comparables (un niveau sans devoir attendu ne se compare pas) — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Direction · lot K · le lien de l'alerte `idle_classrooms` : la page de la classe si une seule, sinon la page du niveau de la première (il n'existe pas de liste des classes) ; `without_students` : la page de la première classe, qui porte son code — appliqué ; autre : une page « classes à relancer » ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Direction · lot K · barres : `ui_progress` existant (cases à la suite, `role="progressbar"`, couleur `role: :student` = bleu de marque) plutôt que `role="img"` avec un jeton « direction » : le helper partagé est hors fiche — appliqué ; autre : ajouter un rôle `school_admin` à `ROLE_FILLS` ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Direction · lot K · la pastille ambre « Inactive » d'une classe sur `levels/show` (UDR §3.4) n'est pas posée : `StudentWorkQuery` (hors fiche) ne lit pas la date du dernier devoir par classe ; la carte perd sa pastille de couleur et gagne la barre « N sur M » — appliqué ; à faire : lire cette date dans `StudentWorkQuery`, puis poser le mot « Inactive » ; recommandé : une retouche.
- [ ] 2026-12-09 · pilotage-produit · Vague 3 · Direction · lot K · « Envoyer le lien » est montré à tous les rangs de la direction, comme le bloc de partage de la page Établissement : aucune policy d'invitation distincte n'existe aujourd'hui (UDR-0092 §3.5 vise un geste qui n'a pas encore de règle) ; la route `school_link_share` accepte `teacher` (identifiant d'un enseignant de l'établissement, 404 sinon) pour écrire « Bonjour <prénom> » côté serveur — appliqué ; recommandé : l'état actuel.

### Lot I (accueil enseignant, exécution)

- [ ] 2026-12-09 · pilotage-produit · Lot I · une assignation échue depuis plus de 14 jours n'est plus un geste (ni « Relancer », ni « Revoir une question ») : sans cette borne, un élève qui n'a jamais rendu un vieux devoir ferait réapparaître le geste chaque jour pour toujours (même fenêtre que l'Historique) — appliqué ; autre : aucune borne (comme le texte de l'UDR) ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot I · la ligne « Relancer » n'est pas un lien mais une ligne avec un bouton « WhatsApp » (un POST ne peut pas être dans un lien) ; une relance déjà faite aujourd'hui écarte « Relancer » et laisse la classe passer au genre suivant — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot I · « exercice de remédiation prêt » = un autre exercice publié de la même fiche que le devoir (`ClassRemediation.pick`), sans la condition « au moins une lacune ouverte » que la page du suivi ajoute : le geste peut mener à un suivi où la section de remédiation est absente, si aucune lacune n'est ouverte — appliqué ; autre : lire aussi les lacunes (requête de plus, `ClassroomGapsQuery`) ; recommandé : l'état actuel, à relire avec les premiers chiffres.
- [ ] 2026-12-09 · pilotage-produit · Lot I · liste de démarrage : l'étape 3 « QR code » mène à la page de la classe (carte du lien, qui porte le bouton QR), aucune route n'ouvrant la fenêtre directement ; l'étape 4 compte aussi un devoir donné avant que `assignment_created` soit journalisé (sinon un ancien enseignant reverrait la liste) — appliqué ; autre : une route d'ouverture directe de la fenêtre du QR ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot I · l'invite « Installer » demande la première classe active **et** la fin de la liste de démarrage (un devoir donné), pour ne jamais paraître pendant le démarrage — appliqué ; autre : la première classe active seule ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot I · un enseignant sans classe cette année mais qui a déjà donné un devoir (liste de démarrage disparue) garde la carte « Ajoutez vos classes » comme unique porte vers la déclaration — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot I · le texte d'erreur de la liste du jour dit « Votre liste du jour ne s'est pas chargée » (vouvoiement de l'enseignant) et non « Ta liste… » comme l'UDR — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot I · D5 touche deux fichiers hors de `classroom/teacher_homes` : `shared/navigation/_home_band` (le bandeau enseignant prend la hauteur de l'élève, plus de `min-h-33`) et `identity/teacher_registrations/new` (texte du panneau gauche de l'inscription passé de `band-ink` à `role_ink_classes`, blanc sur le bleu) ; le budget de requêtes de l'accueil enseignant passe de 32 à 43 (34 mesurées, +4 pour les deux lectures en direct) — appliqué ; recommandé : l'état actuel.
- [ ] 2026-12-09 · pilotage-produit · Lot I · Le squelette de l'accueil (`shared/home/_skeleton`, page de design) lit `shared.home.sections.today.*` : clés ajoutées dans `config/locales/shared/navigation.fr.yml` (hors fiche, requis par `HOME_SECTIONS[:teacher]`). Si la lecture de la liste de démarrage échoue, elle n'est pas affichée (repli `nil`, erreur rapportée) ; sans classe, la carte « Ajoutez vos classes » reste alors l'unique porte.

### Vague 4

- [x] 2026-12-09 · pilotage-produit · Vague 4 · ADR « mesure de santé technique » (`XXXX-mesure-de-sante-technique`, **ratifié par le porteur le 2026-12-09**, statut Accepté ; les trois points ouverts ci-dessous restent à l'option prudente, réversibles) — recommandé : **table `health_samples` par route nommée et par heure**, alimentée par `ActiveSupport::Notifications` et `Rails.error` (histogramme à seuils fixes, cumul en mémoire, une écriture par minute et par processus, purge à 90 jours) ; push lus dans `push_deliveries`, tâches à traiter dans `solid_queue_failed_executions`, sans copie ; autres : une ligne par requête (1,5 M INSERT par jour au volume haut), lecture des journaux de l'hébergeur (Railway hier, Docker sur le VPS Hostinger depuis l'ADR-0140 : URL dans les lignes, rétention courte, jeton qui ouvre le VPS), service tiers de suivi des performances (données de mineurs hors de Lnclass, ADR-0010 et ADR-0049), analyses Cloudflare (URL, offre payante). Points ouverts, option prudente appliquée dans l'ADR : (1) seuil de l'écran — 1,5 s de la maquette gardé, mais c'est un temps serveur hors réseau 3G (un seuil serveur de ~1 s serait plus juste), constante réversible ; (2) namespace `Health` (nouveau, technique) plutôt que `analytics` (réservé aux faits d'usage) ; (3) conservation 90 jours, comme `push_deliveries`.

## Retouches

- …

## Ce qui a dérapé

- L'adresse `app-staging.lnclass.com` de la skill `prod-agent` ne répond pas depuis la session ; `staging.lnclass.com` et `develop.lnclass.com` répondent. Les comptes du jeu standard sont en `01/05/07 0000 00xx` à partir du 11e (`0100000010`…), pas les numéros de l'ancien jeu de démonstration.
- `ycombinator.com` et `paulgraham.com` ne sont pas joignables depuis l'environnement : sources recoupées par la recherche web, à relire à la source.

## Ce qu'on a appris sur la codebase

- Les 27 événements de l'ADR-0151 ont chacun un écrivain dans `app/` (vérifié par recherche).
- L'écran AARRR est vide sur Develop et en local : le jeu standard ne rejoue ni `analytics:backfill` ni le cumul nocturne.
- `/teams/imports/new` sans `kind` répond « page introuvable » (voulu : `require_known_kind`).

## Corrections relevées en passant (hors chantier)

| Quoi | Où | Cycle proposé |
|---|---|---|
| Markdown brut (`**informe**`) dans « Erreur fréquente » de la remédiation | Suivi d'un devoir, enseignant | `/bugfix` |
| « Ma classe » affiche « Rien à faire pour l'instant » (règle 2 de Wave) | Élève | `/retouche` ou vague 3 |
| Fiche de révision : 3,3 s à l'ouverture | Élève | `/optimize` |
| Annonce « bienvenue sur Lnclass — preparer » : majuscule et accent | Contenu des annonces | correction dans l'écran Annonces |
| Bouton « Croissance » de l'accueil équipe = même écran que « Tableau de bord » | Équipe | vague 2 (accueil équipe) |

## Lot X3 — fiche de révision lente : mesure et verdict

Mesure du 2026-12-09, jeu standard (`bin/jeu-standard`, activité réduite, 7 établissements, 1 733 élèves, 75 leçons publiées), élève du Groupe Scolaire Modèle Savane en 2de-Tle, session HTTP réelle (`ActionDispatch::Integration::Session`), page chauffée puis mesurée. Leçon la plus lourde : 4 notions, 73 Ko de HTML.

| Adresse | Temps serveur | Requêtes SQL |
|---|---|---|
| `/student/fiches` | 40 ms (Views 5 ms) | 8 |
| `/courses/:slug/fiche` (élève : rendu direct, pas de 301) | 50 à 60 ms (Views 20 ms) ; 122 ms à froid | 14 |
| `/courses/:slug` (page de la leçon, 4 à 5 notions) | 105 à 135 ms | 60 à 69 |

Verdict : **le serveur n'est pas la cause**. Les 3,3 s observées ne se reproduisent pas côté serveur (cible < 1 s tenue avec un facteur 15) et la fiche ne fait pas de N+1 : 14 requêtes, dont 3 pour la fiche elle-même (`RevisionSheetQuery` lit les notions en un `pluck`). Reste côté client, hors de portée d'un lot serveur : rendu KaTeX (`math_controller`, chunk `auto-render` de 270 Ko chargé à la demande, plus ses polices), feuille `prepare_sheet`, figures SVG, et latence réseau du conteneur de mesure. À confirmer par une mesure navigateur (Lighthouse ou DevTools) sur l'environnement réel, pas par un lot de plus côté serveur.

Seul vrai N+1 relevé, sur la page de la leçon (pas la fiche) : `record_reads` rejoue, pour chaque notion, un `find_by_slug`, le chargement du cours, deux écritures (`essential_reads`, `analytics_events`) chacune dans sa transaction, soit une dizaine de requêtes par notion (60 à 69 au total). Non corrigé ici : cela change un use case et sa transaction, pas un détail de requête.

## Dette laissée derrière

| Quoi | Pourquoi reporté | Chantier de suivi |
|---|---|---|
| Sondage de product-market fit (enseignants) | P3, adultes seulement | à ouvrir |
| Rejouer le journal sur le jeu standard | Hors cadrage ; condition de recette | Lot 0 de la vague 1 |
| Mesure navigateur de la fiche de révision (KaTeX, figures, réseau) | Les 3,3 s ne viennent pas du serveur (X3) | à ouvrir si la lenteur persiste |
| `record_reads` : une dizaine de requêtes par notion à l'ouverture de la leçon | Change un use case et sa transaction | à ouvrir (optimize) |

## Clôture

| | |
|---|---|
| **Livré le** | |
| **PR** | |
| **ADR produits** | |
| **UDR produits** | |

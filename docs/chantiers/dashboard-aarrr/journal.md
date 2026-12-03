# Journal — Tableau de bord AARRR de l'équipe

> Rempli **pendant** le chantier, pas reconstitué à la fin. C'est ici que se capitalise ce qui ne rentre ni dans un ADR ni dans un commit.

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-12-02 | Écran réservé à l'équipe, aucune version direction | Décision du porteur | Non (UDR) |
| 2026-12-02 | Attribution au premier contact, gardée « toujours » : cookie signé 400 j renouvelé (plafond Chrome), puis colonnes sur le compte | Décision du porteur ; plafond navigateur documenté | Oui (attribution-premier-contact) |
| 2026-12-02 | Journal conservé sans limite ; « Actifs de J8 à J14 » (J8–J14) remplace « revenu S2 » ; revenu au mois d'activation ; activation enseignant = 1re assignation ; robots exclus | Décisions du porteur et de l'orchestrateur | Oui (journal) |
| 2026-12-02 | Un journal unique `analytics_events` + agrégats quotidiens, contexte `analytics` | Aucun outil externe ; écran ≤ 400 ms à 10× le volume | Oui (journal-evenements-analytics) |

## À trancher

> Décisions laissées ouvertes ou tranchées par défaut par un agent, en attente du porteur. Relevées chaque jour à 12 h par la boîte de décisions (`docs/workflows/contrat-de-session.md`). Le porteur coche `[x]` et écrit sa réponse à la suite.
> Format d'une entrée : `- [ ] AAAA-MM-JJ · <slug ou PR> · <question> — appliqué : <option> ; autres : <options> ; recommandé : <option>`.

- [x] 2026-12-02 · dashboard-aarrr · sept décisions du cadrage — tranchées (voir `plan.md` § Décisions) : « Actifs de J8 à J14 » (J8 à J14), revenu au mois d'activation, journal sans limite, ligne de politique pour le cookie, première assignation seulement, robots exclus, G remplace tout de suite.
- [ ] 2026-12-02 · dashboard-aarrr · journal sans limite et sans partitionnement : seuil de réexamen 300 M de lignes — appliqué : table unique + mesure mensuelle ; autres : partitionner dès le départ (casse l'unicité inter-jours) ; recommandé : table unique
- [ ] 2026-12-03 · dashboard-aarrr Lot 0 · signature du port : `record(event:)` et `record_many(events:)` en arguments nommés (le test `ports_shape_test` l'impose à tout port ; l'ADR écrivait `record(event)`, corrigé) — appliqué : arguments nommés ; autres : exception au test de forme ; recommandé : arguments nommés
- [ ] 2026-12-03 · dashboard-aarrr Lot 0 · `users.origin_seen_at` en `datetime` (le cookie porte une date) — appliqué : datetime ; autres : date ; recommandé : datetime
- [ ] 2026-12-03 · dashboard-aarrr Lot 0 · `AarrrReadPort` gelé avec arguments nommés (`from:`, `to:`, `population:`, `school_id:`, `classroom_id:`) et un `funnel_by_class` en plus des quatre lectures du plan (la ventilation d'une marche, UDR §3.5) — appliqué : cinq méthodes ; recommandé : idem
- [ ] 2026-12-03 · dashboard-aarrr Lot 0 · routes ajoutées : `POST /analytics/browser-events`, `GET /teams/dashboard/cohorts` et `/teams/dashboard/schools` (actions `cohorts`, `schools` du Lot G) ; ligne de taille du journal de `script/mesure/sobriete` sous l'option `--base` (le script ne touche pas la base sinon) — appliqué : ces adresses ; recommandé : idem
- [ ] 2026-12-03 · dashboard-aarrr Lot 0 · `port_contracts_test` exige un adaptateur par port : `Repositories::Analytics::AarrrReadRepository` ajouté au Lot 0, il relaie à `Queries::Analytics::{AarrrQuery, CohortQuery, SchoolTableQuery}` du Lot F (mêmes méthodes et arguments que le port : `tiles`/`funnel`/`funnel_by_class`, `cohorts`, `schools`) — appliqué : relais ; recommandé : idem
- [ ] 2026-12-02 · dashboard-aarrr Lot G · filtres placés dans le cadre `aarrr_content` (et non au-dessus) : la liste des classes suit l'établissement choisi ; contrepartie, le focus clavier quitte la liste après un changement (« Appliquer » reste) — appliqué : filtres dans le cadre ; autres : filtres dehors avec liste des classes figée ; recommandé : dans le cadre
- [ ] 2026-12-02 · dashboard-aarrr Lot G · clés de langue en `analytics.dashboard.*` (clés complètes, pas `t(".key")`) : les anciennes clés `teams.dashboards.show/filters/schools` existent jusqu'au Lot I et le test de langue interdit les doublons — appliqué : clés complètes ; recommandé : repasser en `t(".key")` au Lot I
- [ ] 2026-12-02 · dashboard-aarrr Lot G · libellé de la marche « Actifs de J8 à J14 » dans `dashboard.fr.yml` : `shared.fr.yml` (Lot 0) porte encore « Actif en semaine 2 » — appliqué : clé propre ; recommandé : corriger `shared.fr.yml` ou retirer sa clé
- [ ] 2026-12-02 · dashboard-aarrr Lot G · « Année » = depuis le début de l'année scolaire ; « Voir plus » affiche les pages 1 à n cumulées ; pas de recherche texte dans la liste des établissements (> 15) ; fichier ajouté hors fiche : `Queries::Analytics::DashboardFilterOptions` (choix établissement/classe) — appliqué : ces choix ; recommandé : idem
- [ ] 2026-12-02 · dashboard-aarrr Lot G · tests de l'ancien Pilotage et de Croissance retirés (contrôleur, système, deux cas de `team_accounts_test`), l'ancien code reste jusqu'au Lot I
- [ ] 2026-12-02 · dashboard-aarrr Lot H · faits sans clé (`login_succeeded`, `share_clicked`, `visit_landed`) : repris seulement avant le premier événement direct du même nom, une fois par (utilisateur, instant exact) — appliqué : ce garde-fou, deux faits au même microsecond pour le même utilisateur n'en font qu'un ; autres : clé synthétique `bf:<table>:<id>` (écart aux clés des lots A–E), ne pas les reprendre ; recommandé : garde-fou
- [ ] 2026-12-02 · dashboard-aarrr Lot H · lacunes de l'historique : `app_opened` (seule la dernière ouverture est stockée), `medal` de `exercise_completed` (valeur dérivée sans historique), `user_id` de `class_created` (créateur non stocké), `page` de `visit_landed` — non repris / laissés vides ; `active_day` repris depuis lectures, séances terminées et devoirs d'enseignant seulement ; classe et établissement pris sur la classe principale actuelle de l'élève — appliqué : ces limites ; recommandé : idem
- [ ] 2026-12-02 · dashboard-aarrr Lot H · durée de la reprise : non mesurée (pas de copie de Develop dans cette session) — à mesurer par `bin/rails analytics:backfill` sur la copie, puis à écrire ici ; reprise possible avec `ONLY=` et `AFTER=` — appliqué : à mesurer à la recette ; recommandé : idem
- [x] 2026-12-03 · dashboard-aarrr Lot E · **non réversible (règle métier)** : une carte activée ne peut pas être annulée aujourd'hui (`CancelCard` refuse), donc `card_cancelled` ne s'écrit jamais ; le critère « −10 000 en avril » exige d'autoriser cette annulation. **Tranché (porteur, 2026-12-02) : oui, mais dans un chantier séparé, plus tard ; `card_cancelled` reste tel quel, non codé dans #740.**
- [x] 2026-12-03 · dashboard-aarrr Lot F · **tranché (porteur, 2026-12-02) : table d'agrégat par élève ajoutée dans #740 (Lot K), mesure avant/après** ; **non réversible (schéma)** : à froid l'écran dépasse 400 ms (2,1 à 2,5 s sur 90 jours à 1 M d'événements) ; cache de 10 min en place ; sous la seconde à froid = table d'agrégat par élève (premier exercice, première lecture, dernière activité).
- [ ] 2026-12-03 · dashboard-aarrr Lot F · tuile Rétention = cohorte complète la plus récente, active exactement à J7 ; entonnoir = inscrits de la période, marches suivantes sans limite de date (les 14 derniers jours sont mécaniquement bas) ; visites `nil` avec filtre établissement ; semaine Sk = jours 7(k−1)+1 à 7k ; k = parrainages / inscrits de la même population ; jour passé corrigé par le rattrapage du lendemain.
- [ ] 2026-12-03 · dashboard-aarrr Lot D · clé d'envoi dans l'URL de notification = `object_key` (pas l'id de ligne, qui n'existe qu'après l'envoi) ; `pwa_installed` sans compte écrit sans `dedup_key`.
- [ ] 2026-12-03 · dashboard-aarrr Lot B · `classroom_joined.source` = voie d'entrée (lien, code, standard) ; `visit_landed.source` = source de la visite elle-même ; `signup_started.flow` ∈ entry, registration, class_link, teacher ; premier écran enseignant `/teacher` non compté.
- [ ] 2026-12-03 · dashboard-aarrr Lot A · durée d'une séance reprise = totale, pause comprise ; `lesson_read` sans classe ; `occurred_at` d'une copie hors ligne = heure de rendu.
- [ ] 2026-12-02 · dashboard-aarrr · Règle d'effacement par utilisateur du journal analytics_events et de analytics_student_facts : inexistante aujourd'hui, à décider dans un chantier séparé (donnée sans nom ni contact). Option prudente appliquée : rien n'est purgé.
- [ ] 2026-12-03 · dashboard-aarrr Lot C · `vouch_for_teacher` est dans `use_cases/school/` (plan.md corrigé) ; `referral_signup` écrit seulement si le parrainage est enregistré.
- [ ] 2026-12-03 · dashboard-aarrr Lot J · `growth_visits.student_id` reste `nullify` (la table est jetable, lue par la reprise) : ajoutée aux `NULLIFIES` du test de schéma ; `analytics_events.user_id` sans clé étrangère (journal qui survit au compte), exception écrite dans le test « every person column references users » — appliqué : exceptions documentées ; autres : clé étrangère `nullify` ; recommandé : exceptions
- [ ] 2026-12-03 · dashboard-aarrr Lot J · `visit_landed` limité à 60 écritures par minute et par adresse (une classe partage le wifi) ; au-delà la page s'affiche, la visite n'est pas écrite — appliqué : 60 ; autres : 30, 120 ; recommandé : 60. `pwa_installed` anonyme : une fois par visiteur du cookie `lnc_origin`, rien sans cookie lisible (la clé « sans clé » du Lot D est retirée)
- [ ] 2026-12-03 · dashboard-aarrr Lot J · « compte équipe désactivé » = compte anonymisé (`anonymized_at`), seul état de désactivation existant ; `EnterByNumber` garde `event_log: nil` par défaut (comme `Authenticate`), tous les contrôleurs le passent
- [ ] 2026-12-02 · dashboard-aarrr Lot K · table `analytics_student_facts` livrée (ADR §4.6) ; ≤ 400 ms tenu par bloc avec un jour en cours normal (tuiles 277, entonnoir 200, cohortes semaine 321, établissements 149 ms), pas la somme (~950 ms) ni le script tel quel (230 000 événements sur le jour en cours : 0,7 à 1,4 s par bloc) — appliqué : en l'état ; autres : agrégats par cohorte et par jour (écran < 100 ms, nouveau lot) ; recommandé : en l'état, puis mesurer en production. Mise en service : rejouer le rollup depuis le premier jour. Enseignants non couverts (lus dans le journal). `SET LOCAL jit = off` dans `Sql.rows`.

## Retouches

> Les retouches de ce chantier après sa livraison ([`retouche.md`](../../workflows/retouche.md)) : `- AAAA-MM-JJ · #<PR> · <ce qui change>`

- 2026-12-03 · #758 · Faits d’arrivée : au-delà de 60 par adresse et par minute, `signup_started` et `invite_opened` ne s'écrivent plus (seul `visit_landed` était limité ; sans cookie, chaque requête avait sa clé neuve et remplissait le journal). Revue de sécurité du train #756 ; le retrait de l'ancien code de Croissance (contacts appelables sans consentement) reste au Lot I

## Ce qui a dérapé

Les impasses, les hypothèses fausses, le temps perdu et sa cause. **Cette section est la plus utile du fichier** : c'est la seule trace de ce qu'il ne faut pas refaire.

- …

## Ce qu'on a appris sur la codebase

- Pas de table d'ouvertures d'app : seulement `users.app_opened_at` / `android_opened_at` (une date par canal).
- Aucune notion de semestre dans la facturation : carte à 10 000 F valable jusqu'au 2027-07-31, accès gratuit 7 jours (`Entities::Billing::Access`).
- Postgres 18, `schema.rb` (pas `structure.sql`), Solid Queue, fuseau Africa/Abidjan (UTC+0).
- Un journal d'audit existe (`audit_log:` injecté par kwarg) : modèle du port du journal d'événements.

## Dette laissée derrière

Ce qu'on a consciemment choisi de ne pas faire, et ce qu'il faudra reprendre.

| Quoi | Pourquoi reporté | Chantier de suivi |
|---|---|---|
| Médaille Bronze sur une copie quasi vide (à vérifier : participation voulue ou défaut) | Hors périmètre, constat de l'inventaire | `/bugfix` à ouvrir |
| Fil d'activité de la direction sans séances d'exercice | Hors périmètre | `/feature` ou `/bugfix` à ouvrir |
| `ClassAdoptionQuery` sans écran | Hors périmètre | à rattacher à un écran ou à supprimer |
| Table `growth_visits` plus écrite après le Lot B | Lue par la reprise ; retrait après | `/refactor` de suivi |
| Durée d'une séance : aucune colonne (calcul `completed_at − started_at`, séance reprise comptée en entier) | Règle à fixer au Lot A, à relire | notée au Lot A |

## Clôture

| | |
|---|---|
| **Livré le** | AAAA-MM-JJ |
| **PR** | |
| **ADR produits** | |
| **UDR produits** | |


## Décisions du porteur (2026-12-02, suite)
- Effacement par utilisateur : même règle que le journal ; l'effacement du journal `analytics_events` et des faits `analytics_student_facts` sera traité ensemble dans un chantier séparé, plus tard.
- Vitesse : ~950 ms à froid (somme des quatre blocs) suffit pour l'instant, pas de nouveau lot. À faire plus tard si besoin : agrégats par cohorte et par jour.

## Reprise de Croissance (#737) — à trancher
- [ ] Develop (#737) a ajouté à l'ancien écran Croissance 4 comportements testés, sans équivalent dans `/teams/dashboard` : période personnalisée invalide ou inversée (retour à la fenêtre par défaut avec alerte), filtre par source et par campagne (64 caractères), liste de contacts appelables paginée par 25, masquage de cette liste sans droit sur les contacts. Le test `teams/growth_controller_test.rb` est supprimé avec la redirection. Option prudente : l'ancien code reste en place jusqu'au Lot I (non lancé) ; à décider avant le Lot I s'ils sont repris dans le tableau de bord.

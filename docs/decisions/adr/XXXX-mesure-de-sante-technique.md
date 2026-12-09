# ADR-XXXX : La santé technique se mesure dans l'application, par une table de mesures agrégées par route et par heure
<!-- index
titre: Mesure de santé technique (latence par écran, erreurs, tâches en échec, push, cumul nocturne)
statut: Accepté
problematique: L'équipe ne sait ni quel écran est lent, ni combien d'erreurs ou de tâches échouent ; les journaux de l'hébergeur sont éphémères et un outil tiers ferait sortir des requêtes d'élèves mineurs
-->

| | |
|---|---|
| **Statut** | Accepté (ratifié par le porteur le 2026-12-09) |
| **Date** | 2026-12-09 |
| **Chantier** | `docs/chantiers/pilotage-produit` (vague 4, Lot L) |
| **Remplace** | — (complète ADR-0049, ADR-0010 et ADR-XXXX-evenements-d-usage-v2 ; `evenements.md` §4 renvoie ici) |
| **Remplacé par** | — |

---

## 1. Contexte et problématique

L'écran « Support et santé » de l'équipe (maquette `docs/chantiers/pilotage-produit/maquettes/equipe-support-sante.html`, Lot L) doit répondre à trois questions : quel écran optimiser (p95 au-dessus de 1,5 s pour un Android en 3G), quel écran réparer, la production va-t-elle bien. Il affiche quatre tuiles et une liste :

| Tuile de la maquette | Donnée nécessaire | Ce que l'application a aujourd'hui |
|---|---|---|
| Écrans sous 1,5 s (p95) ; « Écrans les plus lents » | durée des requêtes, par écran, p50 et p95 | rien : aucun abonné à `ActiveSupport::Notifications` ; la durée n'est que dans la ligne de journal de chaque requête (STDOUT, `config/environments/production.rb`) |
| Erreurs serveur (% des requêtes) | erreurs signalées par `Rails.error` et réponses 5xx | un seul abonné, `ErrorReporting::LogSubscriber` (`config/initializers/error_reporting.rb`), qui **journalise** les erreurs rattrapées ; aucun compte |
| Tâches en échec | jobs Solid Queue en échec | `solid_queue_failed_executions` (même base, ADR-0010), visible dans Mission Control (`/teams/jobs`) ; une tâche relancée ou écartée disparaît de la table, donc aucun historique |
| Push délivrés ; « 2 push » en échec | échecs d'envoi Web Push | `push_deliveries.status` (`delivered`, `retry`, `failed`, `gone`, `disabled`, `not_configured`), conservé 90 jours (`PurgePushDataJob`) |
| « cumul nocturne OK » | durée et succès de `Analytics::RollupDailyCountsJob` (1 h 10) | une ligne de journal « N day(s) aggregated », sans durée ; le dernier jour agrégé se lit dans les agrégats |

Ce n'est pas un fait d'usage : le journal `analytics_events` (ADR-0151, ADR-XXXX-evenements-d-usage-v2) l'exclut (`evenements.md` §4). Il faut donc une source et un stockage à part.

**Hébergement.** La demande cite Railway ; depuis le 2026-11-17 (ADR-0140, ADR-0144), les trois environnements tournent sur un VPS Hostinger (Docker), derrière Cloudflare. Les journaux sont donc ceux des conteneurs Docker du VPS, plus ceux de Railway. La décision ci-dessous ne dépend d'aucun des deux : c'est l'une de ses raisons.

## 2. Moteurs de décision

1. **Mineurs** : aucune donnée personnelle dans une mesure. La clé d'un écran est la route nommée (`contrôleur#action`), jamais l'URL, un paramètre, un identifiant, une IP, un agent utilisateur ni le message d'une erreur.
2. **Aucune dépendance tierce de mesure** : aucun script navigateur (ADR-0049, CSP stricte), aucun service ni agent externe (ADR-0010 : « zéro service tiers en plus »).
3. **Android en 3G** : la mesure ne coûte rien à l'élève, ni octet envoyé, ni requête SQL dans sa requête.
4. **Lecture ≤ 400 ms p95** pour l'écran de l'équipe (même budget que le Cockpit), sur 7 jours et à 10× le volume.
5. **Indépendance de l'hébergeur** : la mesure survit à un changement d'hébergement (déjà arrivé une fois, ADR-0140) et à la rotation des journaux.
6. **Coût borné** : pas de facture mensuelle, pas de stockage qui grandit sans limite.

## 3. Options envisagées

| Option | Pourquoi elle tenait la route | Pourquoi elle a été écartée ou retenue | Coût |
|---|---|---|---|
| **A — Table de mesures par route et par heure, alimentée par `ActiveSupport::Notifications`** (histogramme à seuils fixes, cumul en mémoire, une écriture groupée par minute et par processus) | Mesure dans l'application, sans tiers ; clé = route nommée ; percentiles exacts aux seuils, fusionnables entre heures et processus ; même base, lue en quelques ms | **Retenue** | 1 migration, ~6 fichiers d'infrastructure, 1 purge ; ~60 Mo à 90 jours au volume haut ; < 5 µs par requête |
| B — Une ligne par requête dans une table brute | Percentiles exacts, toute découpe possible après coup | 1 INSERT par requête (≈ 1,5 M par jour au volume haut), ~45 M lignes à 30 jours ; écriture dans le chemin de la requête de l'élève ; purge lourde | Disque et `VACUUM` élevés ; risque sur la latence qu'on veut mesurer |
| C — Lire les journaux de l'hébergeur (Railway hier, Docker sur le VPS Hostinger aujourd'hui) | Rien à coder dans l'application ; la ligne « Completed 200 OK in 123ms » existe déjà | Les lignes portent l'**URL** (identifiants publics, paramètres) : il faudrait les filtrer après coup ; rétention courte et propre à l'hébergeur (Railway : quelques jours selon l'offre ; Docker : rotation du pilote `json-file`) ; lecture qui demande l'API ou le socket Docker, dont le jeton ouvre tout le VPS (ADR-0144 M3) ; aucun agrégat sans un analyseur à écrire et à faire tourner ; à refaire à chaque changement d'hébergeur | Analyseur à maintenir ; accès sensible au VPS ; écran lent ou cache à écrire |
| D — Service tiers de suivi des performances (Sentry, AppSignal, Skylight, New Relic, en agent serveur seul) | Écrans tout faits (traces, percentiles, alertes) ; aucun code de mesure | Contraire au moteur 2 (ADR-0010, et ADR-0049 dès qu'on active leur mesure navigateur) ; par défaut l'agent envoie URL, paramètres et contexte utilisateur des requêtes d'élèves mineurs hors de Lnclass ; facture mensuelle | ~25 à 100 € par mois ; une dépendance de plus ; données de mineurs chez un tiers |
| E — Analyses de Cloudflare (bord du réseau, sans script) | Voit le temps réseau réel, que l'application ne voit pas | Découpe par chemin d'URL (identifiants) ; journaux détaillés réservés aux offres Enterprise ; tiers | Offre payante ; même objection que D |

*Mesure côté navigateur (Navigation Timing, `web-vitals`) : écartée d'office, ADR-0049 interdit tout script de mesure.*

## 4. Décision

> **Nous mesurons la santé technique dans l'application. Un abonné à `ActiveSupport::Notifications` et un abonné à `Rails.error` cumulent en mémoire, par heure (UTC = Abidjan), les requêtes par route nommée (nombre, réponses 5xx, histogramme de durée à seuils fixes), les jobs par classe (nombre, échecs, durée) et les erreurs par classe ; chaque processus écrit son cumul toutes les 60 s dans une table `health_samples` par un seul `INSERT … ON CONFLICT DO UPDATE` additif. Les échecs d'envoi push se lisent dans `push_deliveries` et les tâches à traiter dans `solid_queue_failed_executions`, sans copie. La table est purgée à 90 jours.**

### 4.1 Table `health_samples`

| Colonne | Type | Règle |
|---|---|---|
| `hour` | timestamptz, NOT NULL | début de l'heure, UTC |
| `kind` | varchar(8), NOT NULL | CHECK `request`, `job`, `error` |
| `key` | varchar(120), NOT NULL | `request` : `contrôleur#action` (ex. `catalog/revision_sheets#show`) ; `job` : classe du job ; `error` : classe de l'erreur et source (`ActiveRecord::Deadlocked@application.action_dispatch`). CHECK `key !~ '[?=]'` : jamais une URL |
| `count` | integer, NOT NULL | requêtes, exécutions ou signalements |
| `failures` | integer, NOT NULL, 0 | `request` : réponses ≥ 500 ou exception ; `job` : exécutions terminées en exception ; `error` : signalements non rattrapés (`handled: false`) |
| `duration_ms_sum`, `duration_ms_max` | bigint, integer | durée serveur (`process_action.action_controller`, `perform.active_job`) |
| `le_100` … `le_10000`, `gt_10000` | integer × 11, NOT NULL, 0 | histogramme : nombre de durées ≤ 100, 200, 300, 500, 750, 1 000, 1 500, 2 000, 3 000, 10 000 ms, et au-delà |

`UNIQUE (hour, kind, key)` ; index `(kind, hour)`. **Aucune colonne d'utilisateur, d'établissement, d'URL, d'IP ni de message.**

Les seuils sont fixes : un histogramme s'additionne entre processus et entre heures, un percentile non. Le p50 et le p95 se lisent par interpolation dans la classe qui les contient ; la part « sous 1,5 s » est **exacte** (1 500 est un seuil). Précision du p95 : la largeur de sa classe (± 250 ms vers 1 s).

### 4.2 Sources

| Mesure | Source | Écriture |
|---|---|---|
| Latence par écran | `process_action.action_controller` : `payload[:controller]`, `payload[:action]`, `payload[:status]`, `payload[:exception]`, durée de l'événement | cumul `request` ; exclus : `rails/health#show` (`/up`), Mission Control, `ActiveStorage` ; toutes les méthodes sont comptées (une soumission est mesurée aussi), l'écran ne classe que les GET |
| Erreurs signalées | `Rails.error.subscribe` (nouvel abonné, à côté du `LogSubscriber` existant) : classe, `source`, `handled` | cumul `error` ; ni message, ni contexte, ni trace |
| Tâches Solid Queue | `perform.active_job` : classe, durée, exception | cumul `job` (historique sur 90 jours, y compris des tâches relancées ou écartées depuis) ; **à traiter maintenant** : `COUNT(*)` de `solid_queue_failed_executions` par classe, lien vers `/teams/jobs` |
| Échecs d'envoi push | `push_deliveries` (existant) : statuts sur 7 jours | aucune ; « Push délivrés » = `delivered` / (`delivered` + `retry` + `failed` + `gone`) ; `disabled` et `not_configured` ne comptent pas |
| Cumul nocturne | `job` de clé `Analytics::RollupDailyCountsJob` (durée, échec) **et** dernier jour agrégé (`rolled_up_at` des agrégats) | « OK » = dernier jour agrégé = hier et dernière exécution sans échec ; sinon le retard en jours |

### 4.3 Écriture

- **Rien dans la requête de l'élève** : l'abonné incrémente un `Hash` en mémoire sous un `Mutex` (quelques µs) ; aucune requête SQL, aucun octet ajouté à la réponse.
- **Une écriture groupée par minute et par processus** (web Puma et worker Solid Queue) : un fil `Concurrent::TimerTask` démarré à la première mesure du processus (donc après le fork de Puma), plus une écriture à l'arrêt (`at_exit`). Un seul `INSERT … ON CONFLICT (hour, kind, key) DO UPDATE SET count = health_samples.count + excluded.count, …, duration_ms_max = GREATEST(…)`.
- **Un échec d'écriture ne casse rien** : rattrapé, signalé par `Rails.error.report(…, handled: true)` (journalisé par le `LogSubscriber`), le cumul de cette minute est perdu. Écart borné et assumé à la règle « pas d'échec avalé », comme le journal d'usage (ADR-0151 §4.4).
- Un processus tué perd au plus sa dernière minute.
- Désactivé en test (`config.x.health.enabled = false`, activé par le test de l'abonné) et pour les environnements de PR.

### 4.4 Lecture

`Queries::Health::Overview#call(since:)` lit 7 jours : `health_samples` par `(kind, hour)`, `push_deliveries` par `sent_at`, `solid_queue_failed_executions` en entier. Un écran est compté s'il a au moins 50 requêtes GET sur la période (en dessous, son p95 ne veut rien dire). Libellé d'un écran : clé I18n `teams.health.routes.<contrôleur>.<action>`, à défaut la route nommée.

### 4.5 Volumétrie et budget

Hypothèse haute (ADR-0151 §4.5, 10× aujourd'hui) : 15 000 élèves actifs par jour, ~100 requêtes chacun, soit ~1,5 M requêtes par jour.

| Grandeur | Estimation |
|---|---|
| Lignes par jour | ~250 routes servies × 24 h + ~40 jobs × 24 + quelques classes d'erreur ≈ **7 000** au pire (beaucoup de routes ne sont pas servies chaque heure) |
| À 90 jours | ~630 000 lignes, **~60 Mo** index compris ; purge quotidienne au-delà |
| Écritures | 1 instruction par minute et par processus (~4 processus) : ~5 800 par jour, au lieu de 1,5 M |
| Coût par requête | < 5 µs (incrément en mémoire) |
| Lecture de l'écran (7 jours) | ~50 000 lignes par l'index `(kind, hour)`, sommes groupées : < 50 ms ; `push_deliveries` 7 jours par `sent_at` : < 50 ms ; total < 150 ms, mis en cache 5 min |

## 5. Conséquences

### 🟢 Positives

- Les quatre tuiles et la liste « Écrans les plus lents » ont une source dans l'application, sans tiers ni script, lisible en moins de 150 ms.
- Aucune donnée d'élève dans les mesures : ni utilisateur, ni URL, ni message.
- La mesure survit au changement d'hébergeur et à la rotation des journaux ; 90 jours d'historique permettent de comparer avant et après une optimisation (`/optimize`, « bench après, chiffré »).
- Les tâches relancées ou écartées laissent une trace (comptes de `job`), ce que Mission Control ne garde pas.

### 🔴 Coûts consentis

- **Temps serveur seulement.** Le réseau 3G (latence, transfert), le rendu et le JavaScript du navigateur ne sont pas mesurés : l'interdiction de tout script de mesure (ADR-0049) l'impose. Le seuil de 1,5 s de la maquette est un temps **perçu** ; comparé au temps serveur, il est généreux. L'écran dit « temps serveur, hors réseau ».
- p50 et p95 approchés à la largeur d'une classe de l'histogramme ; une découpe qui n'est pas dans la clé (par établissement, par appareil) n'existe pas, voulu.
- Jusqu'à une minute de mesures perdue à l'arrêt brutal d'un processus ; un échec d'écriture est avalé (signalé seulement).
- Un fil de plus par processus et une connexion de base par minute (le pool garde sa marge de 2, `config/database.yml`).
- Les erreurs ne gardent que leur classe : pour comprendre, il faut toujours lire le journal du conteneur (la mesure dit « combien », le journal dit « quoi »).
- Les écrans partent de zéro à la mise en service : pas d'historique avant le déploiement.

## 6. Notes d'implémentation

Rangement : la collecte est technique (pas de règle métier) et vit dans l'infrastructure ; le calcul des percentiles est du Ruby pur, dans le domaine ; la lecture est une query CQRS servie par un use case de l'équipe, comme le Cockpit (politique injectée, ADR-0028). Namespace retenu (option prudente, le porteur ratifie l'ADR) : `Health` (voir le journal, À trancher).

| Fichier | Rôle |
|---|---|
| `db/migrate/…_create_health_samples.rb` | table et contraintes du §4.1 |
| `app/domain/entities/health/latency_histogram.rb` | seuils (`BOUNDS_MS = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 10_000]`), `add(ms)`, `merge`, `percentile(0.95)`, `share_under(1500)` |
| `app/infrastructure/health/collector.rb` | cumul en mémoire (`Mutex`), `record_request`, `record_job`, `record_error`, `flush` |
| `app/infrastructure/health/sample_store.rb` | l'`INSERT … ON CONFLICT DO UPDATE` additif, la purge à 90 jours |
| `config/initializers/health.rb` | abonnements `process_action.action_controller`, `perform.active_job`, `Rails.error.subscribe` |
| `app/jobs/health/purge_samples_job.rb` + `config/recurring.yml` | purge quotidienne (nombre supprimé journalisé, zéro compris) |
| `app/infrastructure/queries/health/overview.rb` | lecture du §4.4 |

```ruby
# config/initializers/health.rb
ActiveSupport::Notifications.subscribe("process_action.action_controller") do |event|
  payload = event.payload
  key = "#{payload[:controller].to_s.underscore.delete_suffix('_controller')}##{payload[:action]}"
  next if Health::Collector::IGNORED.include?(key)

  status = payload[:exception] ? 500 : payload[:status].to_i
  Health::Collector.instance.record_request(key:, ms: event.duration.round, failed: status >= 500)
end

ActiveSupport::Notifications.subscribe("perform.active_job") do |event|
  Health::Collector.instance.record_job(key: event.payload[:job].class.name, ms: event.duration.round,
                                        failed: event.payload[:exception_object].present?)
end

Rails.error.subscribe(Health::ErrorCounter.new) # report(error, handled:, …) → record_error(key: "#{error.class}@#{source}", unhandled: !handled)
```

À ne pas faire : lire `payload[:path]`, `payload[:params]`, `request.fullpath` ou `error.message` ; écrire dans la base depuis l'abonné ; ajouter une gemme de mesure.

## 7. Comment vérifier que la décision est respectée

- **Aucune donnée personnelle** : test de schéma, `health_samples` n'a que les colonnes du §4.1 (aucune `user_id`, `path`, `ip`, `message`) ; test de l'abonné, une requête sur `/eleve/fiches/<public_id>?q=…` écrit la clé `contrôleur#action`, sans `/`, `?` ni identifiant ; une erreur dont le message contient un numéro n'écrit que sa classe.
- **Rien dans la requête de l'élève** : test d'intégration, `assert_no_queries` sur les requêtes SQL de `health_samples` pendant une requête ; l'écriture n'a lieu qu'au `flush`.
- **Additivité** : test du store, deux `flush` de deux collecteurs sur la même heure additionnent `count` et l'histogramme, `duration_ms_max` garde le plus grand.
- **Percentiles** : test de `LatencyHistogram` (p95 interpolé, `share_under(1500)` exact, fusion).
- **Budget de lecture** : test de performance de `Queries::Health::Overview` sur 90 jours générés au volume haut, p95 ≤ 400 ms (comme le Cockpit).
- **Aucun tiers** : test existant de la CSP (ADR-0049) ; garde-fou `grep -Ei 'sentry|appsignal|skylight|newrelic|scout_apm|datadog|honeybadger|rollbar' Gemfile` vide.
- **Purge** : test du job, une ligne de 91 jours disparaît, une de 89 jours reste.

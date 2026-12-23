# Configuration — secrets et variables d'environnement

> **À configurer dans le nouveau projet avant la première mise en ligne.**
> Ce document liste ce qui doit exister, où, et ce qui casse si ça manque. Aucune valeur réelle n'y figure et aucune ne doit y être ajoutée : ce fichier est versionné.

---

## 1. Secrets GitHub Actions

À déclarer dans **Settings → Secrets and variables → Actions → New repository secret**.

### Analyse de sécurité — `security.yml`

| Secret | Rôle | Si absent |
|---|---|---|
| `STRIX_LLM` | Le modèle utilisé par le scanner, ex. `openrouter/<fournisseur>/<modèle>` | Le scan sort en code 1 → **le job échoue à chaque PR** |
| `LLM_API_KEY` | La clé d'API du fournisseur | Idem |

C'est l'échec constaté sur la [PR #14](https://github.com/Lnclassapp/App.Lnclassapp/pull/14) : le workflow existe, les secrets non.

Deux variables apparaissent dans l'aide de l'outil mais **ne sont pas câblées** dans notre workflow — ne les déclarer que si on les branche explicitement :

- `LLM_API_BASE` — uniquement pour un modèle exécuté en local
- `EXA_API_KEY`, `PERPLEXITY_API_KEY` — recherche web, optionnelles

> ⚠️ **Deuxième défaut du même workflow, indépendant des clés.** L'étape `Upload SARIF` échoue avec *« The CodeQL Action does not support uploading multiple SARIF runs with the same category »* : `strix_runs` contient plusieurs fichiers `findings.sarif`. Configurer les clés ne suffira donc pas — il faut aussi n'envoyer qu'un seul run, ou donner une `category` distincte à chacun.
>
> **Tant que les deux ne sont pas réglés, ce job est rouge sur chaque PR. Une CI durablement rouge cesse d'être lue** — mieux vaut retirer le workflow que le laisser échouer.

---

### Déploiement — `deploiement.yml` (ADR-0144)

Ces secrets ne vont **pas** dans *Repository secrets*. Créer deux Environments (*Settings › Environments*), chacun limité à sa branche (*Deployment branches › Selected branches and tags*, une règle de type **Branch**, au nom exact, sans joker ni règle de type *Tag*) :

| Environment | Branche autorisée |
|---|---|
| `develop` | `Develop` seule |
| `production` | `main` seule |

| Secret | Environment(s) | Rôle | Si absent |
|---|---|---|---|
| `HOSTINGER_API_TOKEN` | les deux (un jeton distinct par Environment, recommandé) | Jeton de l'API Hostinger, accès à tout le VPS | Le workflow échoue avant tout envoi, en nommant le secret |
| `GH_DEPLOY_TOKEN` | les deux | Jeton GitHub en lecture seule du dépôt (contenu), pour construire l'image | Idem |
| `LNCLASS_RAILS_MASTER_KEY` | `production` seule, facultatif | Clé maîtresse Rails | Le `.env` du VPS la garde ; posée, elle prime |
| `LNCLASS_R2_ACCESS_KEY_ID` | `production` seule, facultatif | Accès au stockage R2 | Idem |
| `LNCLASS_R2_SECRET_ACCESS_KEY` | `production` seule, facultatif | Accès au stockage R2 | Idem |
| `LNCLASS_CLAUDE_AGENTAI_SECRET` | `production` seule, facultatif | Secret du contact Claude AgentAI | Idem |

**Jamais au niveau du dépôt (*Repository secrets*)** : toute branche de chantier pourrait alors lire le jeton Hostinger. Sans Environments (offre GitHub Free, dépôt privé), ne rien poser : le déploiement reste manuel (`script/hostinger/deployer.py`, depuis une session Claude Code).

### Livraison automatique — `promotion.yml`

Suspendue tant que `PROMOTION_SUSPENDUE` vaut `true`. Mise en service, dans l'ordre ; les étapes 1 à 4 et 7 sont des réglages du porteur :

1. **Créer la GitHub App « Lnclass Livraison »** (*Settings › Developer settings › GitHub Apps*, au nom du propriétaire du dépôt) : webhook désactivé, permissions *Contents* et *Workflows* en écriture, rien d'autre. L'installer sur `App.Lnclassapp` seulement, puis générer une clé privée.
2. **Environment `promotion`** (*Settings › Environments*), limité à la branche `main` : le workflow tourne depuis la branche par défaut. Y poser le secret `LIVRAISON_APP_PRIVATE_KEY`, le contenu entier du fichier `.pem`.
3. **Variable du dépôt** `LIVRAISON_APP_CLIENT_ID` : le *Client ID* de l'App. Ce n'est pas un secret.
4. **Statut `pr` obligatoire sur `Develop`** (*Settings › Rules*). Un commit direct de documentation sur `Develop` devient alors impossible : il passe aussi par une PR.
5. **Refusionner `main` dans `Develop`** par un commit de fusion, jamais en squash : chaque livraison manuelle laisse sur `main` un commit que `Develop` n'a pas, et la promotion s'arrête dessus.
6. **Répéter à blanc**, une fois cette version du workflow sur `main` : *Actions › Promotion › Run workflow*, depuis `main`, case « Répétition » cochée. Suite complète et fumée jouent, `main` ne bouge pas, même suspendue. La répétition n'utilise pas la clé de l'App : c'est la première vraie livraison qui l'éprouve.
7. **Retirer `PROMOTION_SUSPENDUE`** (*Settings › Secrets and variables › Actions › Variables*). La remettre à `true` arrête tout.

---

## 2. Variables d'environnement de production

### Obligatoires

| Variable | Rôle | Si absente |
|---|---|---|
| `RAILS_MASTER_KEY` | Déchiffre `config/credentials.yml.enc` | **L'application ne démarre pas.** Contenu de `config/master.key`, qui est gitignoré — envoyée par `script/hostinger/deployer.py` depuis le secret `LNCLASS_RAILS_MASTER_KEY` |
| `DATABASE_URL` | Connexion PostgreSQL | L'application ne démarre pas. Construite au démarrage du conteneur depuis `/secrets/db_password` (`deploy/hostinger/*.yaml`) |
| `RAILS_ENV` | `production` | Valeurs par défaut de développement en production |
| `BUCKET_NAME`, `BUCKET_ENDPOINT`, `BUCKET_ACCESS_KEY_ID`, `BUCKET_SECRET_ACCESS_KEY` | Service `railway` de `config/storage.yml` (ADR-0047 ; nom historique gardé : il est écrit dans `active_storage_blobs.service_name`), bucket R2 de Cloudflare posé par `script/hostinger/deployer.py` | **L'application ne démarre pas** (`missing required option :name`) : `/up` ne répond pas, le déploiement échoue |
| `APP_HOSTS` | Domaines servis, séparés par des virgules (`config.hosts`) ; posée par `script/hostinger/deployer.py` | Seul `localhost` est servi : toute page répond 403, sauf `/up` |

### Facultatives — hôtes et stockage

| Variable | Rôle |
|---|---|
| `CANONICAL_HOST` | Hôte des adresses partagées et indexées du blog : lien `canonical`, `og:url`, `og:image`, `/sitemap.xml` et ligne `Sitemap:` de `/robots.txt` (`config.x.canonical_host`, ADR-0074 §4.6). `lnclass.com` par défaut ; `www.lnclass.com` pour l'autre choix. **Doit aussi figurer dans `APP_HOSTS`**, sinon les adresses partagées répondent 403 ; le démarrage de production le signale alors dans le journal (`[config] WARNING: CANONICAL_HOST … is not in config.hosts`). En changer après indexation demande une nouvelle indexation. **Develop** : `app-develop.lnclass.com` (ADR-0074, amendement du 2026-10-07). L'indexation ne dépend pas de cette variable : hors des hôtes `lnclass.com` et `www.lnclass.com`, `/robots.txt` interdit tout robot et chaque réponse porte `X-Robots-Tag: noindex, nofollow` |
| `SCHOOL_SPACE_ENABLED` | Drapeau du pilote : le lien et la fenêtre « Espace établissement » de la page d'accueil publique (`Rails.configuration.x.pilot_flags[:school_space_enabled]`, `config/initializers/pilot_flags.rb`, chantier mvp-teacher-student, CA-A2). **Éteint par défaut**, jusqu'au 2 novembre ; `true`, `1`, `on` ou `yes` l'allume, toute autre valeur ou l'absence de la variable le laisse éteint |
| `TEACHER_ANNOUNCEMENTS_ENABLED` | Drapeau du pilote : l'enseignant rédige des annonces (« Mes annonces », le formulaire ; `Rails.configuration.x.pilot_flags[:teacher_announcements_enabled]`, chantier mvp-teacher-student, décision du 2026-10-24). **Éteint par défaut** : l'enseignant lit « Reçues » sans onglets, « Mes annonces » et le formulaire le renvoient à « Reçues » ; mêmes valeurs que `SCHOOL_SPACE_ENABLED` pour l'allumer |
| `ANDROID_PACKAGE_NAME` | Identifiant de l'app Android déclaré dans `/.well-known/assetlinks.json` (`config.x.android`, ADR-0084 §4.7). `com.lnclass.student` par défaut (production) ; **Develop** : `com.lnclass.student.develop` |
| `ANDROID_TEACHER_PACKAGE_NAME` | Identifiant de l'app « Lnclass Teacher » déclaré dans `/.well-known/assetlinks.json` (ADR-0086 §4.7). `com.lnclass.teacher` par défaut (production) ; **Develop** : `com.lnclass.teacher.develop` |
| `ANDROID_STUDENT_STORE_URL`, `ANDROID_TEACHER_STORE_URL` | Fiches Play Store des deux apps (ADR-0086 §4.5) : le refus de l'autre app y envoie. Vides tant que les apps ne sont pas publiées : le refus mène au site |
| `ANDROID_CERT_FINGERPRINTS` | Empreintes SHA-256 des certificats qui signent l'app Android, séparées par des virgules (`AA:BB:…`). Production : celle de la clé de signature d'app de la Play Console (Intégrité de l'application) ; Develop : celle de la clé des APK de test, commune aux deux apps (alias `lnclass-test`, gardée par le porteur hors dépôt), `55:E0:B1:98:E5:42:A5:88:D2:17:F1:EB:8E:26:E7:CE:E7:A2:19:42:38:D2:D4:44:74:07:9E:B4:AA:A4:37:B3`, posée le 2026-10-08. Vide : aucun lien ne s'ouvre dans l'app, le navigateur les ouvre |
| `BUCKET_REGION` | Région du bucket, `auto` par défaut |
| `BUCKET_FORCE_PATH_STYLE` | `true` si le bucket annonce des URL en *path-style* |

### Pré-déploiement et invitation d'amorçage

| Variable | Rôle |
|---|---|
| `TEAM_BOOTSTRAP_CONTACT` | Numéro du premier membre de l'équipe (ADR-0034, ADR-0038). Tant qu'aucun compte équipe n'existe, chaque déploiement révoque l'invitation ouverte et imprime **un** nouveau lien dans les logs du pré-déploiement. Absente : aucune invitation |

La commande de préparation est `bin/rails db:prepare db:seed` : `bin/docker-entrypoint` la joue avant Puma quand `PREPARE_DATABASE=1` (production, `deploy/hostinger/compose.yaml`) ; Develop joue `db:seed` en tâche de fond (`deploy/hostinger/test.yaml`). En production, `db:prepare` ne sème jamais (`seeds: false` dans `config/database.yml`) : sans cela, sur une base neuve, il semait avant que `db:seed` ne sème à nouveau, et deux liens s'imprimaient par déploiement (amendement du 2026-09-29).

### Déploiement automatique

Railway n'existe plus : un push sur `Develop` ou `main` déploie l'environnement de la branche sur le VPS Hostinger (`.github/workflows/deploiement.yml`, ADR-0140 et ADR-0144). Un push qui ne touche que de la documentation (hors `docs/contenus/`) ne déploie pas.

- **Preuve de l'arbre** : pour `main`, le job vérifie d'abord que l'arbre a eu son `ci` vert (`script/ci/tested_tree`). Sans preuve, il échoue avant tout appel à Hostinger. `Develop` n'a pas cette garde.
- **Où regarder** : onglet *Actions*, workflow *Déploiement*, un run par push. Le dernier pas, `/up`, doit être vert.
- **Relancer** : *Actions › Déploiement › Run workflow*, depuis la branche de l'environnement, avec le SHA complet à déployer ([`retour-arriere.md`](retour-arriere.md) §2).

### Environnements de PR (Railway, historique)

> **Désactivés depuis le 2026-10-28** (décision du porteur), et Railway n'héberge plus Lnclass depuis le 2026-11-17 : cette section n'est qu'un historique. Le code qui reconnaît un environnement de PR (`config/pr_environment.rb`) reste, inactif sans `PR_BASE_ENVIRONMENT`.

Variables posées **sur Develop**, non scellées, que Railway copie dans l'environnement de chaque PR. La production ne les porte pas : rien n'y change (ADR-0108).

| Variable | Rôle | Si absente |
|---|---|---|
| `PR_BASE_ENVIRONMENT` | Nom de l'environnement dont les PR héritent : `Develop`. Un environnement dont `RAILWAY_ENVIRONMENT_NAME` diffère de cette valeur est un environnement de PR (`PrEnvironment.active?`, `config/pr_environment.rb`) | Aucun environnement de PR : ni mot de passe, ni adaptateur `async`, le worker Solid Queue tourne dans Puma comme avant (ADR-0052) |
| `PR_ACCESS_PASSWORD` | Mot de passe commun (Basic HTTP, identifiant libre) qui ferme toute page d'un environnement de PR, avant le routeur. Seul `/up` reste libre, pour le contrôle de santé de Railway | **Tout est refusé (401) dans l'environnement de PR**, sauf `/up` : un oubli ferme l'accès. Sans effet hors environnement de PR. Le changer sur Develop ne vaut que pour les PR (re)déployées ensuite |

Dans un environnement de PR, les tâches de fond s'exécutent dans le processus web (Active Job `async`) et les tâches planifiées ne tournent pas.

Au démarrage, un environnement de PR l'écrit dans le journal (`[config] PR environment (base …, name …)`), avec un avertissement si `PR_ACCESS_PASSWORD` manque.

**Renommer ou dupliquer Develop** : la comparaison tient compte de la casse. Develop renommé garde la variable à son nouveau nom ; une copie durable de Develop (recette, démo) perd la variable, sinon elle devient « environnement de PR » : mot de passe, et comptes de test au PIN connu semés dans sa base (ADR-0108 §5).

**Réglages Railway, au tableau de bord (hors dépôt, tenus par le porteur) :**

1. *Project Settings › Environments* : PR Environments activés, base `Develop` ; **Bot PR Environments activés** (Railway compte comme PR de robot une PR ouverte par Claude, même au nom du porteur : sans ce réglage, son environnement est créé vide, sans service) ; Focused PR Environments désactivés.
2. Variables de Develop : `PR_BASE_ENVIRONMENT=Develop` et `PR_ACCESS_PASSWORD=<mot de passe choisi>`, non scellées. Vérifier qu'aucune variable indispensable n'est scellée (`RAILS_MASTER_KEY`, `DATABASE_URL`, `BUCKET_*`) : elle manquerait dans les PR.
3. *Service web de Develop › Settings › Deploy › Serverless* : activé. Les PR en héritent ; Develop reste éveillé grâce à son worker.
4. Après la fusion du chantier : ouvrir une PR d'essai, constater les données, le mot de passe et la veille, et vérifier dans le journal que le stockage de fichiers de la PR n'est pas celui de Develop.

### Environnement Demo (demo.lnclass.com)

Chantier standard-de-test, Lot H. L'environnement Railway nommé `Demo` (casse et espaces ignorés, `DemoEnvironment.active?`, `config/demo_environment.rb`) est un stade à part : ni production, ni environnement de PR, même si `PR_BASE_ENVIRONMENT` y a été copiée depuis Develop (`PrEnvironment.active?` y est faux : pas de mot de passe PR, pas d'adaptateur `async`, worker Solid Queue normal). `bin/rails db:prepare db:seed` y sème, à chaque déploiement et sans rien supprimer, l'identité, le référentiel, les établissements du référentiel et le jeu standard (`db/seeds/standard.rb`, élèves, enseignants et directions au PIN de test public `2468` : c'est une démo). Il ne charge ni `contenus`, ni les leçons du dépôt (`contenus:charger` se tait), ni `lecons_completes`, ni les comptes de développement.

**Comptes équipe : seulement si `DEMO_TEAM_PIN` est posée** (variable **scellée**) : les trois comptes équipe du jeu prennent ce PIN. Sans elle, aucun compte équipe utilisable (un administrateur inerte, au PIN aléatoire, publie les leçons du jeu). Le PIN suit la variable à chaque déploiement (pose, rotation, retrait), et aucun second facteur n'est créé : chaque compte équipe enrôle le sien à sa première connexion : un PIN public sur un compte équipe d'un site ouvert donnerait l'administration à tout visiteur. `STANDARD_TEAM_PIN` est ignorée sur Demo.

**Pas de remise à zéro automatique** : le semis est idempotent, il ne vide rien, car une remise à zéro supprimerait les données des visiteurs. Pour repartir de zéro, à la main au tableau de bord Railway : recréer la base PostgreSQL de Demo (la supprimer puis en ajouter une, en reliant `DATABASE_URL`), puis redéployer ; le pré-déploiement (`db:prepare db:seed`) recrée tout. `bin/jeu-standard --reset` ne vaut que pour une base locale.

**À poser sur Demo :**

| Variable | Valeur |
|---|---|
| `RAILS_MASTER_KEY` | Contenu de `config/master.key` |
| `RAILS_ENV` | `production` |
| `DATABASE_URL` | Celle de **sa propre** base PostgreSQL |
| `BUCKET_NAME`, `BUCKET_ENDPOINT`, `BUCKET_ACCESS_KEY_ID`, `BUCKET_SECRET_ACCESS_KEY` (et au besoin `BUCKET_REGION`, `BUCKET_FORCE_PATH_STYLE`) | Ceux de **son propre** bucket |
| `APP_HOSTS` | `demo.lnclass.com` |
| `CANONICAL_HOST` | `demo.lnclass.com` |
| `DEMO_TEAM_PIN` | PIN des comptes équipe, **scellée** ; absente : pas de compte équipe |
| `SCHOOL_SPACE_ENABLED`, `TEACHER_ANNOUNCEMENTS_ENABLED` | Drapeaux du pilote, au choix |
| `WEB_CONCURRENCY`, `RAILS_MAX_THREADS`, `JOB_CONCURRENCY`, `RAILS_LOG_LEVEL` | Facultatives, valeurs par défaut sinon |
| `RAILWAY_ENVIRONMENT_NAME`, `PORT` | Nom de l'environnement (nom historique, lu par les semis) et port d'écoute |

**À ne pas copier depuis Develop :**

| Variable | Pourquoi |
|---|---|
| `PR_BASE_ENVIRONMENT`, `PR_ACCESS_PASSWORD` | Sans effet sur Demo (jamais un environnement de PR) : ne pas les y laisser, elles feraient croire le contraire |
| `TEAM_BOOTSTRAP_CONTACT` | Imprimerait un lien d'invitation équipe dans les logs d'un site ouvert |
| `DATABASE_URL`, `BUCKET_*` de Develop | Demo écrirait dans la base et les fichiers de Develop |
| `ANDROID_PACKAGE_NAME`, `ANDROID_TEACHER_PACKAGE_NAME`, `ANDROID_STUDENT_STORE_URL`, `ANDROID_TEACHER_STORE_URL`, `ANDROID_CERT_FINGERPRINTS` | Les apps de test ne s'ouvrent pas sur demo.lnclass.com |
| `STANDARD_TEAM_PIN`, `STANDARD_LESSONS_LIMIT`, `STANDARD_MANIFEST`, `STANDARD_QUIET` | Réglages du semis local, ignorés ou contre-productifs sur Demo |

### Jeu standard sur Develop

Chantier standard-de-test, Lot I (ADR standard-de-test §4 point 5). À chaque déploiement de Develop (reconnu par `RAILWAY_ENVIRONMENT_NAME=Develop`, jamais production, Demo ni une PR), le semis **ajoute** ce qui manque du jeu standard : les trois établissements, leurs classes, les élèves, enseignants et directions (PIN de test public `2468`, comme en PR). Puis l'activité simulée du jeu (`standard/activite`, Lot B), sur les seuls comptes du jeu : un vrai testeur qui a rejoint une classe ou un établissement du jeu n'y est ni rejoué ni redaté. Le premier déploiement qui la joue est plus long (quelques minutes). **Rien n'est supprimé ni modifié** : un contact du jeu déjà pris par un autre compte (autre rôle ou autre nom, un vrai testeur par exemple) est laissé tel quel, sans rattachement, et une ligne `[standard] 05******10 déjà pris par un autre compte` le signale dans le journal du déploiement (contact masqué). Un établissement réel qui porterait le nom d'un établissement du jeu n'est jamais repris : le jeu n'est alors pas semé, et le journal le dit. Les leçons du manifeste restent chargées par `contenus:charger`, jamais une seconde fois par le jeu. Un échec du jeu ne fait pas échouer le déploiement : il est imprimé et journalisé (`[standard] semis impossible sur Develop : …`).

**Comptes équipe du jeu : seulement si `STANDARD_TEAM_PIN` est posée sur Develop**, en variable **scellée** : app-develop.lnclass.com est un site ouvert, un PIN public sur un compte équipe y donnerait l'administration à tout visiteur. Sans elle, aucun compte équipe du jeu. Avec elle, les trois comptes équipe sont créés une fois à ce PIN, sans second facteur (chacun enrôle le sien à sa première connexion) ; un compte déjà là n'est jamais modifié, une rotation de la variable ne change donc pas leur PIN. Sur Demo, c'est `DEMO_TEAM_PIN` qui compte (`STANDARD_TEAM_PIN` y est ignorée).

| Variable | Valeur |
|---|---|
| `STANDARD_TEAM_PIN` | PIN des comptes équipe du jeu sur Develop, **scellée** ; absente : pas de compte équipe du jeu |

### Facultatives — réglage de charge

Toutes ont une valeur par défaut raisonnable. À ne toucher qu'avec une mesure à l'appui.

| Variable | Rôle |
|---|---|
| `WEB_CONCURRENCY` | Nombre de processus Puma |
| `RAILS_MAX_THREADS` | Threads web par processus (3 par défaut) ; le pool de connexions vaut le plus grand de ce nombre et de 3 (threads des jobs), plus 2 |
| `JOB_CONCURRENCY` | Concurrence des jobs Solid Queue |
| `PORT` | Port d'écoute de Thruster (8080 sur le VPS) |
| `RAILS_LOG_LEVEL` | `info` par défaut |
| `PIDFILE` | Chemin du fichier PID |

### Développement local uniquement

`DATABASE_NAME` · `DATABASE_USERNAME` · `DATABASE_PASSWORD` · `DATABASE_PORT` — lues par `config/database.yml`. En production, `DATABASE_URL` prime.

`CHROME_BIN` · `CHROMEDRIVER_PATH` — lues par `test/application_system_test_case.rb` et `bin/check-chrome`. Un Chrome et son pilote locaux, hors snap, par exemple Chrome for Testing :

```bash
CHROME_BIN=~/.cache/chrome-for-testing/chrome-linux64/chrome \
CHROMEDRIVER_PATH=~/.cache/chrome-for-testing/chromedriver-linux64/chromedriver \
  bin/ci
```

Sans elles, selenium-manager trouve Chrome (runner GitHub) ou le télécharge (réseau requis). `bin/check-chrome` arrête `bin/ci` avec un message explicite si le navigateur ne démarre pas.

> Dans l'ancienne application, `config/database.yml` contenait un mot de passe de développement **en clair et versionné**. Toléré parce qu'il ne concernait qu'une base locale. **Dans le nouveau projet, ces quatre variables doivent venir d'un `.env` non versionné.**

---

## 3. Trois réglages absents qui casseront en production

Constatés dans `config/environments/production.rb` de l'ancienne application. Ce ne sont pas des variables à déclarer, ce sont des décisions à prendre.

### `force_ssl` est commenté

```ruby
# config/environments/production.rb
# config.assume_ssl = true      ← ligne 28, commentée
# config.force_ssl  = true      ← ligne 31, commentée
```

Le cookie de session porte à lui seul toute l'authentification. Sans HTTPS forcé, il circule en clair. **Prérequis bloquant** — voir [`securite.md`](../chantiers/refonte-application/securite.md).

### Le stockage des fichiers est sur le disque local

```ruby
config.active_storage.service = :local
```

En production, le disque du conteneur est **éphémère** : chaque déploiement efface les fichiers téléversés. Les images de couverture et les messages vocaux disparaîtraient à la première mise à jour, sans erreur ni avertissement.

**Réglé dans le nouveau projet par l'[ADR-0047](../decisions/adr/)** : service `railway` (bucket S3-compatible, R2 de Cloudflare depuis l'ADR-0140 ; nom gardé) en production, fichiers servis par l'application (`rails_storage_proxy`), variables `BUCKET_*` du §2.

Aucune variante d'image n'est générée (ADR-0060 : la photo est recadrée par le navigateur et servie telle quelle) : `config.active_storage.variant_processor = :disabled` dans `config/application.rb`, pour tous les environnements. Ni `image_processing` ni libvips ne sont dans l'image ; sans ce réglage, chaque démarrage réclamait la gem `image_processing` dans les logs. Une fonctionnalité qui voudrait des variantes rouvre la question par un ADR (gem, libvips dans le `Dockerfile`, processeur `:vips`). Preuve : `test/config/storage_test.rb`.

### L'hôte des liens de mail est un exemple

```ruby
config.action_mailer.default_url_options = { host: "example.com" }
```

Et la configuration SMTP est entièrement commentée. Tout lien envoyé par courriel pointerait vers `example.com`.

**Ça devient bloquant dès qu'un parcours de récupération de mot de passe existe** — et c'est précisément ce que le nouveau projet doit livrer, puisque l'ancien n'en avait aucun. Si la récupération passe par SMS plutôt que par courriel, ce sont les identifiants du fournisseur SMS qu'il faut prévoir ici.

---

## 4. Configuration des tests et de la CI — trois pièges vérifiés

Les trois ont été constatés sur la [PR #14](https://github.com/Lnclassapp/App.Lnclassapp/pull/14), où ils ont fait échouer la CI alors que tout était vert en local. Ce ne sont pas des bugs applicatifs : ce sont des erreurs de configuration, et elles se reproduiront à l'identique dans le nouveau projet si on ne les prévoit pas.

### 4.1 Le seuil de couverture ne doit pas s'appliquer aux exécutions partielles

`minimum_coverage` posé dans `test_helper.rb` s'applique à **toutes** les exécutions, y compris celles qui ne lancent qu'un sous-ensemble de la suite.

Constat : le job « Parcours critiques » ne lance que les 6 tests système. Couverture naturelle **42,49 % lignes / 4,01 % branches** — très en dessous du seuil, qui vise la suite complète.

```
Line coverage (42.49%) is below the expected minimum coverage (45.00%).
SimpleCov failed with exit 2 due to a coverage related error
```

Le job échoue alors que rien n'est cassé. **Un seuil est une mesure de suite complète ; l'appliquer à un sous-ensemble produit un faux négatif garanti.**

**Parade** — désactiver la mesure sur toute exécution partielle, via la variable que `test_helper.rb` doit prévoir dès le départ :

```yaml
# .github/workflows/ci.yml — job des parcours système
- name: Run System Tests
  env:
    COVERAGE: "0"          # le seuil est vérifié par le job de suite complète
  run: bin/rails db:test:prepare test:system
```

Le pre-commit applique déjà ce principe : il lance `COVERAGE=0 bin/rails test <fichiers ciblés>`.

### 4.2 `SimpleCov.track_files` est déprécié

```
[DEPRECATION] `SimpleCov.track_files` is deprecated.
Replace with `SimpleCov.cover "{app,lib}/**/*.rb"`
```

`cover` fait ce que faisait `track_files` — inclure les fichiers présents sur disque mais jamais chargés — **et** restreint le rapport à l'ensemble correspondant.

```ruby
# test/test_helper.rb
SimpleCov.start "rails" do
  enable_coverage :branch
  cover "{app,lib}/**/*.rb"   # et non : track_files
  minimum_coverage line: 100, branch: 100
end
```

Cette ligne n'est pas cosmétique : **sans elle, les fichiers qu'aucun test ne charge disparaissent du rapport et la couverture affichée grimpe artificiellement.** Dans l'ancienne application, l'écart était de 27 points sur le seul domaine.

### 4.3 `rack_test` ne connaît pas la visibilité — un test système vert en local ne prouve rien

C'est le piège le plus coûteux, parce qu'il donne l'assurance inverse de la réalité.

Sous `rack_test` (pilote par défaut, sans navigateur), Capybara **ignore la visibilité CSS** : un élément caché dans un menu déroulant fermé est trouvé comme s'il était affiché. Sous Chrome headless, il ne l'est pas.

```
expected to find text "Déconnexion" … (However, it was found 2 times including non-visible text.)
Capybara::ExpectationNotMet: expected to find visible button "Déconnexion" that is not disabled
  … Also found "", which matched the selector but not all filters.
```

Deux tests d'authentification passaient en local et échouaient en CI, pour cette seule raison : ils cherchaient un bouton vivant dans un menu qu'il fallait ouvrir d'abord.

**Trois règles qui en découlent :**

1. **Les parcours système se valident dans un vrai navigateur, jamais sous `rack_test`.** Si Chrome headless n'est pas disponible localement, un test système vert est **non prouvé**, pas prouvé — et il faut le dire ainsi dans la PR plutôt que de le compter comme une garantie.
2. **Un test qui cherche un élément dans un menu ouvre le menu d'abord.** `click_on "…"` sur le déclencheur, puis l'assertion.
3. **Les captures d'écran d'échec sont le premier réflexe de diagnostic.** La CI les écrit dans `tmp/screenshots/` — les publier en artefact, au même titre que le rapport de couverture.

---

## 5. Ce qui ne doit jamais être versionné

| Fichier | État attendu |
|---|---|
| `config/master.key` | gitignoré — `/config/*.key` |
| `.env`, `.env.local` | gitignorés |
| `config/credentials.yml.enc` | **versionné**, c'est sa raison d'être — il est chiffré |
| `.claude/settings.local.json` | gitignoré — permissions personnelles |

Vérification :

```bash
git check-ignore -v config/master.key .env
```

Une sortie vide sur l'un d'eux signifie qu'il **sera** committé.

---

## 6. Checklist avant la première mise en ligne

- [ ] `RAILS_MASTER_KEY` posée dans les secrets des GitHub Environments (`LNCLASS_RAILS_MASTER_KEY`), et `config/master.key` conservée ailleurs qu'en local — la perdre rend `credentials.yml.enc` définitivement illisible
- [ ] `DATABASE_URL` fournie par le service PostgreSQL lié
- [ ] `force_ssl` **décommenté et vérifié actif** en production
- [ ] Stockage des fichiers sur un service persistant, pas `:local`
- [ ] `default_url_options[:host]` pointe sur le vrai domaine
- [ ] Le canal de récupération de mot de passe (SMTP ou SMS) est configuré et testé
- [ ] `STRIX_LLM` et `LLM_API_KEY` posées — **ou** `security.yml` retiré
- [ ] L'upload SARIF n'envoie qu'un run par catégorie
- [ ] `git check-ignore` confirme que `master.key` et `.env` sont ignorés
- [ ] Aucun secret dans l'historique git : `git log -p | grep -iE "api[_-]?key|secret|password"` ne remonte rien de réel
- [ ] Le seuil de couverture n'est appliqué qu'aux exécutions de suite complète (`COVERAGE=0` sur les jobs partiels)
- [ ] `SimpleCov.cover` est utilisé, pas `track_files`
- [ ] Les parcours système tournent sous Chrome headless en CI, et les captures d'échec sont publiées en artefact

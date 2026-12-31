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
| `LNCLASS_CLAUDE_AGENTAI_SECRET` | `production` seule, facultatif | Secret du contact Claude AgentAI | Idem |
| `LNCLASS_NODE_SECRET_KEY_BASE`, `LNCLASS_NODE_PRIMARY_KEY`, `LNCLASS_NODE_DETERMINISTIC_KEY`, `LNCLASS_NODE_KEY_DERIVATION_SALT` | `production` seule, facultatifs | Les clés de l'application TypeScript, égales à celles des *credentials* de Rails (`secret_key_base` et `active_record_encryption`) | Rails sert comme avant ; seuls le passage à Node ([`retour-arriere.md`](retour-arriere.md) §8) et sa [répétition](../../js/trial/rehearsal/README.md) sont refusés |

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

### Copie hors du serveur — `copie.yml`

Chaque semaine, une copie chiffrée de la base part vers une boîte Gmail (ADR-0140, amendement du 2026-12-31). Rien ne part tant que le porteur n'a pas fait ces étapes lui-même. **Aucune de ces valeurs ne passe par une conversation, GitHub ou un fichier du dépôt.**

1. **Choisir la boîte.** Une boîte Gmail réservée aux copies est conseillée : le mot de passe de l'étape 2 ouvre la boîte entière. Y activer la validation en deux étapes.
2. **Créer un mot de passe d'application** : <https://myaccount.google.com/apppasswords>. Google donne 16 lettres. Il se révoque au même endroit.
3. **Créer la clé** : 32 caractères ou plus, au hasard (lettres, chiffres, « . », « _ », « - »), par exemple avec un gestionnaire de mots de passe. **La garder ailleurs que dans cette boîte : sans elle, aucune copie ne s'ouvre.**
4. **Installer** : panneau Hostinger › VPS › *Docker Manager*, nouveau projet nommé `lnclass-copie`, coller [`deploy/hostinger/copie.yaml`](../../deploy/hostinger/copie.yaml), saisir `BACKUP_KEY`, `MAIL_USER` et `MAIL_PASSWORD`. Le premier envoi part dans l'heure ; le journal du projet dit pourquoi si rien n'arrive.
5. **Essayer une restauration** de la copie reçue ([retour arrière, §10](retour-arriere.md#10-restaurer-depuis-une-copie-reçue-par-e-mail)). Avant cet essai, la copie ne compte pas.
6. **Allumer la surveillance** : variable de dépôt `COPIE_ACTIVE` = `true`. Chaque matin, *Copie hors du serveur* vérifie la dernière copie ; un retard ouvre l'issue « Copie en retard ». À refermer à la main une fois réglé. « Envoyée » veut dire acceptée par Gmail : vérifier l'arrivée dans la boîte en triant les anciennes.

Ensuite :

- **Garder les 8 dernières copies et supprimer les plus anciennes**, corbeille comprise : une donnée d'élève effacée de Lnclass y reste sinon, et la boîte est limitée à 15 Go.
- **Changer la clé** : chaque copie s'ouvre avec la clé de son époque. Garder l'ancienne tant que ses copies existent.
- **Mettre à jour** `copie.yaml` : le recoller dans le projet. Aucun déploiement n'y touche.
- **Arrêter** : mettre `COPIE_ACTIVE` à `false`, arrêter le projet, révoquer le mot de passe d'application.

---

## 2. Variables d'environnement de production

### Obligatoires

| Variable | Rôle | Si absente |
|---|---|---|
| `RAILS_MASTER_KEY` | Déchiffre `config/credentials.yml.enc` | **L'application ne démarre pas.** Contenu de `config/master.key`, qui est gitignoré — envoyée par `script/hostinger/deployer.py` depuis le secret `LNCLASS_RAILS_MASTER_KEY` |
| `DATABASE_URL` | Connexion PostgreSQL | L'application ne démarre pas. Construite au démarrage du conteneur depuis `/secrets/db_password` (`deploy/hostinger/*.yaml`) |
| `RAILS_ENV` | `production` | Valeurs par défaut de développement en production |
| `BUCKET_NAME`, `BUCKET_ENDPOINT`, `BUCKET_ACCESS_KEY_ID`, `BUCKET_SECRET_ACCESS_KEY` | Service `railway` de `config/storage.yml` (ADR-0047 ; nom historique gardé : il est écrit dans `active_storage_blobs.service_name`), ancien bucket R2 de Cloudflare ; valeurs gardées dans le `.env` du VPS, que `script/hostinger/deployer.py` ne touche plus. Plus aucun nouveau fichier n'y va depuis le 2026-12-30 (ADR-0140) ; le service reste déclaré pour les anciens (bucket éteint : fichier absent, 404 et journal, jamais 500), donc les variables restent exigées | **L'application ne démarre pas** (`missing required option :name`) : `/up` ne répond pas, le déploiement échoue |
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
| `HQ_URL`, `HQ_FACTS_SECRET` ou `HQ_FACTS_SECRET_FILE` | Application TypeScript seulement (`js/`) : l'adresse https de l'application interne de l'équipe et le secret, 32 caractères au moins, qui signe les envois. Les deux ou aucune ; `HQ_FACTS_SECRET_FILE` seule ne demande rien. Absentes : aucun fait ne part. Production : le fichier est celui que HQ garde sur le serveur, jamais recopié, et l'envoi s'ouvre au déploiement ([`retour-arriere.md`](retour-arriere.md) §9). Jamais posées ailleurs |
| `RAILS_ASSETS_PATH` | Application TypeScript seulement (`js/`) : le dossier `public/assets` laissé par Rails, en lecture seule, le temps de la bascule. Un fichier de `/assets/` absent de Node y est cherché. Absente : 404 pour ces anciens fichiers |
| `ACTIVE_STORAGE_SERVICE` | `local` : fichiers sur le volume Docker du VPS (production, Staging, Develop) ; vide : le bucket. Posée par `deploy/hostinger/*.yaml` |
| `ACTIVE_STORAGE_VOLUME` | `1` : le volume des fichiers est monté. Sans elle, la production refuse `local` et ne démarre pas. Posée par `deploy/hostinger/compose.yaml`, à côté du volume |
| `SERVED_BY` | Qui sert la production : `rails` (défaut) ou `node`. Gardée dans le `.env` du VPS, changée par `deployer.py` seulement ([`retour-arriere.md`](retour-arriere.md) §8) |
| `RAILS_REPLICAS` | `0` : Rails est arrêté pendant que Node sert ; vide : allumé (défaut). Gardée dans le `.env` du VPS, changée par `deployer.py` seulement. À ne pas confondre avec `APP_REPLICAS=0`, la maintenance, qui arrête les deux côtés |
| `RAILS_JOBS` | `off` : Puma ne lance pas Solid Queue, l'autre application joue les tâches programmées. Toute autre valeur, ou rien : comme avant. Posée par `deployer.py` avec `SERVED_BY` |
| `BUCKET_REGION` | Région du bucket, `auto` par défaut |
| `BUCKET_FORCE_PATH_STYLE` | `true` si le bucket annonce des URL en *path-style* |

### Pré-déploiement et invitation d'amorçage

| Variable | Rôle |
|---|---|
| `TEAM_BOOTSTRAP_CONTACT` | Numéro du premier membre de l'équipe (ADR-0034, ADR-0038). Tant qu'aucun compte équipe n'existe, chaque déploiement révoque l'invitation ouverte et imprime **un** nouveau lien dans les logs du pré-déploiement. Absente : aucune invitation |

La commande de préparation est `bin/rails db:prepare db:seed` : `bin/docker-entrypoint` la joue avant Puma quand `PREPARE_DATABASE=1` (production, `deploy/hostinger/compose.yaml`) ; Develop joue `db:seed` en tâche de fond (`deploy/hostinger/test.yaml`). En production, `db:prepare` ne sème jamais (`seeds: false` dans `config/database.yml`) : sans cela, sur une base neuve, il semait avant que `db:seed` ne sème à nouveau, et deux liens s'imprimaient par déploiement (amendement du 2026-09-29).

### Déploiement automatique

Railway n'existe plus : un push sur `Develop` ou `main` déploie l'environnement de la branche sur le VPS Hostinger (`.github/workflows/deploiement.yml`, ADR-0140 et ADR-0144). Un push qui ne touche que de la documentation (hors `docs/contenus/`) ne déploie pas.

- **Preuve de l'arbre** : pour `main`, le job vérifie d'abord que l'arbre a eu son `ci` vert (`script/ci/tested_tree`). Sans preuve, il échoue avant tout appel à Hostinger. `Develop` n'a pas cette garde. La suite TypeScript est verte pour toute preuve ; les tests Rails ne tournent que si le code Rails diffère d'un arbre déjà prouvé ([ADR-0160](../decisions/adr/0160-tests-de-chaque-contexte.md)).
- **Où regarder** : onglet *Actions*, workflow *Déploiement*, un run par push. Le dernier pas, `/up`, doit être vert.
- **Relancer** : *Actions › Déploiement › Run workflow*, depuis la branche de l'environnement, avec le SHA complet à déployer ([`retour-arriere.md`](retour-arriere.md) §2).

### Environnements de PR (Railway, historique)

> **Désactivés depuis le 2026-10-28** (décision du porteur), et Railway n'héberge plus Lnclass depuis le 2026-11-17 : cette section n'est qu'un historique. Le code qui reconnaît un environnement de PR (`config/pr_environment.rb`) reste, inactif sans `PR_BASE_ENVIRONMENT` ; il ne sème plus aucune donnée de test (2026-12-23).

Variables posées **sur Develop**, non scellées, que Railway copie dans l'environnement de chaque PR. La production ne les porte pas : rien n'y change (ADR-0108).

| Variable | Rôle | Si absente |
|---|---|---|
| `PR_BASE_ENVIRONMENT` | Nom de l'environnement dont les PR héritent : `Develop`. Un environnement dont `RAILWAY_ENVIRONMENT_NAME` diffère de cette valeur est un environnement de PR (`PrEnvironment.active?`, `config/pr_environment.rb`) | Aucun environnement de PR : ni mot de passe, ni adaptateur `async`, le worker Solid Queue tourne dans Puma comme avant (ADR-0052) |
| `PR_ACCESS_PASSWORD` | Mot de passe commun (Basic HTTP, identifiant libre) qui ferme toute page d'un environnement de PR, avant le routeur. Seul `/up` reste libre, pour le contrôle de santé de Railway | **Tout est refusé (401) dans l'environnement de PR**, sauf `/up` : un oubli ferme l'accès. Sans effet hors environnement de PR. Le changer sur Develop ne vaut que pour les PR (re)déployées ensuite |

Dans un environnement de PR, les tâches de fond s'exécutent dans le processus web (Active Job `async`) et les tâches planifiées ne tournent pas.

Au démarrage, un environnement de PR l'écrit dans le journal (`[config] PR environment (base …, name …)`), avec un avertissement si `PR_ACCESS_PASSWORD` manque.

**Renommer ou dupliquer Develop** : la comparaison tient compte de la casse. Develop renommé garde la variable à son nouveau nom ; une copie durable de Develop (recette, démo) perd la variable, sinon elle devient « environnement de PR », fermé par un mot de passe (ADR-0108 §5).

**Réglages Railway, au tableau de bord (hors dépôt, tenus par le porteur) :**

1. *Project Settings › Environments* : PR Environments activés, base `Develop` ; **Bot PR Environments activés** (Railway compte comme PR de robot une PR ouverte par Claude, même au nom du porteur : sans ce réglage, son environnement est créé vide, sans service) ; Focused PR Environments désactivés.
2. Variables de Develop : `PR_BASE_ENVIRONMENT=Develop` et `PR_ACCESS_PASSWORD=<mot de passe choisi>`, non scellées. Vérifier qu'aucune variable indispensable n'est scellée (`RAILS_MASTER_KEY`, `DATABASE_URL`, `BUCKET_*`) : elle manquerait dans les PR.
3. *Service web de Develop › Settings › Deploy › Serverless* : activé. Les PR en héritent ; Develop reste éveillé grâce à son worker.
4. Après la fusion du chantier : ouvrir une PR d'essai, constater les données, le mot de passe et la veille, et vérifier dans le journal que le stockage de fichiers de la PR n'est pas celui de Develop.

### Comptes de test sur Develop

Le déploiement de Develop ne crée plus d'établissement ni de compte fictif depuis le 2026-12-23 (chantier [`jeux-de-donnees-retires`](../chantiers/jeux-de-donnees-retires/fiche.md)) ; sa base a été vidée ce jour-là. Tant qu'elle n'a aucun compte équipe, chaque démarrage écrit dans le journal du conteneur une nouvelle invitation pour `TEAM_BOOTSTRAP_CONTACT`. `STANDARD_TEAM_PIN` ne sert plus : la retirer de Develop. Les leçons restent chargées par `contenus:charger`.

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

**Réglé dans le nouveau projet** : les fichiers sont sur un volume Docker du VPS, qui survit aux déploiements ([ADR-0140](../decisions/adr/0140-hebergement-hostinger.md), amendement du 2026-12-30), et servis par l'application (`rails_storage_proxy`). L'ancien bucket (service `railway`, ADR-0047) reste déclaré pour les fichiers qui le citent.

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

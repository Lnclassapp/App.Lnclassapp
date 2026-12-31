# ADR-0140 : La production tourne sur un VPS Hostinger, derrière Cloudflare
<!-- index
titre: Production sur un VPS Hostinger (Docker), Cloudflare devant, fichiers et sauvegardes sur le serveur
statut: Accepté
problematique: PlanetScale refuse les cartes prépayées ; il faut un hébergement bon marché payable par le porteur.
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-11-17 |
| **Chantier** | `docs/chantiers/hebergement-cloudflare` |
| **Remplace** | ADR-0139 (production sur Cloudflare Containers et PlanetScale) |
| **Remplacé par** | — |

---

## 1. Contexte et problématique

L'ADR-0139 mettait l'application dans un conteneur Cloudflare et la base sur PlanetScale (17 $ par mois). PlanetScale refuse la carte prépayée du porteur. Il faut un hébergement payable par cette carte, au coût le plus bas, sans réécrire l'application (`Dockerfile` inchangé).

## 2. Moteurs de décision

- Le coût mensuel, payable par carte prépayée.
- La base jamais exposée sur Internet.
- Une session d'agent ne sort qu'en HTTPS : tout doit se piloter par API, sans SSH.
- Pouvoir revenir sur Railway pendant 7 jours.

## 3. Options envisagées

| Option | Pourquoi elle tenait la route | Pourquoi elle a été écartée |
|---|---|---|
| A — ADR-0139 (Cloudflare Containers, PlanetScale) | Rien à administrer | PlanetScale refuse la carte du porteur |
| B — Base seule sur un VPS, Rails dans un conteneur Cloudflare | Rails géré par Cloudflare | Base ouverte sur Internet, Workers Paid en plus |
| C — Tout sur un VPS Hostinger KVM 2 (Paris), Cloudflare devant | Un seul prix fixe, base sur aucun port public | Retenue ; serveur à entretenir |

## 4. Décision

- VPS Hostinger KVM 2 (2 vCPU, 8 Go, Paris), Ubuntu 26.04 avec Docker ; mises à jour de sécurité automatiques, fail2ban, pare-feu Hostinger : SSH ouvert, 80 et 443 aux seules plages de Cloudflare.
- Projet Docker `lnclass` (`deploy/hostinger/compose.yaml`) : Rails (Thruster, Puma, Solid Queue), Postgres 18 sur aucun port publié (mot de passe tiré sur le serveur), Caddy pour HTTPS (Let's Encrypt, IP réelle lue dans `CF-Connecting-IP`), sauvegarde `pg_dump` chaque nuit à 3 h 15 (vers R2 à l'origine ; sur le serveur depuis l'amendement du 2026-12-30).
- Le gestionnaire Docker de Hostinger ne construit pas d'image : `deploy/hostinger/construction.yaml` construit `lnclass-app:<sha>` sur le serveur depuis l'archive GitHub (jeton en lecture seule), puis `lnclass` démarre cette image.
- Les secrets vont dans le `.env` de chaque projet par `script/hostinger/deployer.py`, qui n'en affiche aucun. Un redéploiement garde le `.env` du VPS (relu par l'API Hostinger) ; les secrets de reconstruction sont aussi dans les variables de l'environnement Claude Code (`LNCLASS_RAILS_MASTER_KEY`, `LNCLASS_CLAUDE_AGENTAI_SECRET`, `GH_DEPLOY_TOKEN`), qui priment. Railway ne sert plus qu'à créer un projet absent, tant qu'il existe.
- Les fichiers étaient sur R2 (`lnclass-production`) jusqu'à l'amendement du 2026-12-30. La bascule (`deploy/hostinger/bascule.yaml`) copie fichiers et base, puis compare les deux côtés.
- **Amendement du 2026-11-17 (décision du porteur, « 1A 2A ») :** Staging et Develop quittent Railway pour le même VPS, projets `lnclass-staging` et `lnclass-develop` (`deploy/hostinger/test.yaml`) : base neuve remplie du jeu standard, fichiers sur un volume Docker (`ACTIVE_STORAGE_SERVICE=local`), mémoire et CPU plafonnés, application seule sur le réseau `lnclass_web`, servie par le Caddy de la production sous ses noms. Les environnements de PR disparaissent avec Railway : une PR se teste en local (`bin/tester-pr`).
- **Amendement du 2026-12-30 (décision du porteur) :** pas de stockage Cloudflare tant que le projet reste petit. R2 n'est pas activé sur le compte.
  - Fichiers de la production sur le volume Docker `storage` (`ACTIVE_STORAGE_SERVICE=local`). La production n'accepte `local` qu'avec `ACTIVE_STORAGE_VOLUME=1`, posé à côté du volume dans `deploy/hostinger/compose.yaml`.
  - Sauvegarde de nuit sur le volume `backups` : un dossier `lnclass-<date>-<heure>/` avec `base.dump` et `files/`, 7 jours gardés, fichiers inchangés en liens durs. À partir de 85 % de disque utilisé, elle efface d'abord les sauvegardes de plus de 7 jours, sauf la plus récente ; si cela ne suffit pas, elle échoue au lieu de remplir le disque de la base.
  - Fichiers en base écartés : ils gonfleraient chaque `pg_dump` et la mémoire de Postgres.
  - Le service `railway` reste déclaré : d'anciens fichiers le citent en base. Tant que R2 est éteint, un tel fichier est traité comme absent (404) et peut être supprimé ou remplacé (`RetiredS3Service`). Il redeviendra lisible si R2 est activé. Un fichier supprimé pendant ce temps (photo d'un compte effacé comprise) reste sur l'ancien bucket, avec une ligne au journal : si R2 est rallumé, on récupère seulement les fichiers encore cités en base, puis on vide tout le bucket. Le déploiement ne lit plus les secrets `LNCLASS_R2_*` ; le `.env` du serveur garde les anciennes valeurs `BUCKET_*`.
  - À rouvrir quand le projet grandit : une copie quotidienne hors du serveur.
- **Amendement du 2026-12-31 (décision du porteur) :** une copie chiffrée de la base part chaque semaine vers la boîte Gmail du porteur ([chantier](../../chantiers/copie-hors-serveur/fiche.md)).
  - Projet Docker à part, `lnclass-copie` (`deploy/hostinger/copie.yaml`), que le porteur installe lui-même dans le panneau. Il lit le volume `lnclass_backups` en lecture seule et ne touche ni à l'application, ni à la base.
  - Deux services séparés : `chiffrement` a la clé et la base, sans aucun réseau ; `courrier` a le réseau et le mot de passe d'envoi, mais ne voit que des fichiers déjà chiffrés (GnuPG, AES-256).
  - La clé, l'adresse et le mot de passe d'application vivent dans les variables de ce projet, chez Hostinger. Qui ouvre le panneau ou tient le jeton Hostinger peut les lire : une boîte réservée aux copies est conseillée. La clé est aussi gardée par le porteur, ailleurs que dans cette boîte.
  - Écartés : R2 (toujours pas activé), une copie quotidienne (place dans la boîte), les sons et images (trop lourds).
  - À rouvrir quand la base compressée approche 170 Mo : la copie refuse alors de partir et le signale.

## 5. Conséquences

### 🟢 Positives

- Un prix fixe, sans facture à l'usage pour la production.
- La base n'est joignable que depuis le réseau Docker du serveur.

### 🔴 Coûts consentis

- Le serveur est à nous : mises à jour, disque et sauvegardes à surveiller.
- Depuis le 2026-12-30, les sauvegardes de nuit sont sur le même serveur que la base : serveur perdu, sauvegardes perdues. Seule la sauvegarde hebdomadaire du serveur entier par Hostinger couvre ce cas, avec jusqu'à une semaine de perte.
- Déployer demande deux appels (construction, puis démarrage) : pas encore de déploiement automatique à la fusion sur `main`, `Staging` ou `Develop`.
- Staging et Develop partagent le serveur de la production : plafonnés, ils ne peuvent pas la priver de mémoire, mais une construction d'image prend du CPU au serveur.
- Les scripts et skills qui citent Railway pour la production sont à reprendre.

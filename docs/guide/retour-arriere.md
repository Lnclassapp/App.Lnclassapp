# Retour arrière

> Comment revenir à la version précédente de l'application sur le VPS Hostinger, quand c'est sans risque, quand c'est impossible, et que faire quand un déploiement n'est pas parti.
> Les environnements tournent sur le VPS depuis l'[ADR-0140](../decisions/adr/0140-hebergement-hostinger.md) ; GitHub les déploie à chaque push ([ADR-0144](../decisions/adr/0144-deploiement-continu-hostinger.md)). Railway n'existe plus.

---

## 1. Ce qui se passe à un déploiement

Chaque push sur `Develop` ou `main` lance le workflow *Déploiement* ([`configuration.md`](configuration.md) §2) : `Develop` → develop, `main` → production. Dans l'ordre :

1. **Preuve de l'arbre** (`main`) : le `ci` vert de l'arbre, sinon rien n'est envoyé.
2. **Construction** de l'image `lnclass-app:<sha>` sur le VPS (`deployer.py construction`). Une image déjà construite pour ce SHA est réutilisée (« déjà là »).
3. **Démarrage** du projet de l'environnement avec cette image. Au démarrage, le conteneur joue `bin/rails db:prepare db:seed` : les migrations passent sur la base de l'environnement.
4. **Contrôle** de `/up` sur le site de l'environnement, jusqu'à un 200.

Il en découle la seule règle à retenir :

> **Revenir à l'image précédente ne défait pas les migrations.** L'ancienne image tourne sur la base telle que la nouvelle l'a laissée.

## 2. Revenir à l'image précédente

1. Relever le SHA précédent : l'historique des runs du workflow (onglet *Actions › Déploiement*), ou `git log --first-parent origin/main` pour la production.
2. *Actions › Déploiement › Run workflow* : choisir la branche de l'environnement (`main` pour la production) et coller le SHA complet dans `sha`. Un run manuel qui attend derrière un déploiement en cours est remplacé si un push arrive entre-temps (règle de `concurrency` de GitHub) : vérifier qu'il est bien parti, sinon le relancer.

L'image `lnclass-app:<sha>` est encore sur le VPS : la construction répond « déjà là » et le démarrage est rapide. Le workflow a toujours le code de déploiement de la tête de la branche ; seule la révision déployée est celle du SHA.

Preuve expirée (arbre testé il y a plus de 30 jours, `main`) : le workflow refuse. Lancer alors `python3 -I script/hostinger/deployer.py …` à la main, depuis une session Claude Code (usage en tête du script).

**Exception : une version de production d'avant le passage des fichiers sur le serveur (ADR-0140, amendement du 2026-12-30).** Ne pas utiliser le workflow : il enverrait la configuration actuelle, que l'ancienne application refuse au démarrage, et le site tomberait. Corriger en avant, ou lancer `script/hostinger/deployer.py` à la main depuis une copie du dépôt placée sur l'ancien SHA. Les sons et images ajoutés depuis seront alors illisibles jusqu'au retour à la version actuelle.

Après un retour arrière, la branche porte toujours le code fautif : **le prochain push la redéploie**. Le correctif suit le chemin normal, `Develop` → `main` ([`conventions.md`](conventions.md) §3).

## 3. Quand c'est sans risque

Le retour arrière est sûr quand **toutes** les migrations jouées depuis l'image précédente sont additives :

- une table ou une colonne **ajoutée**, nullable ou avec une valeur par défaut : l'ancien code ne la lit pas ;
- un index ajouté ;
- des données **recopiées** vers un nouvel endroit, l'ancien restant en place.

C'est le cas de toute première livraison d'une migration en deux temps ([`conventions.md`](conventions.md) §7). Pour savoir ce que la dernière promotion a joué, il suffit de comparer `db/migrate/` entre les deux commits déployés, ou de lire la liste des fichiers de la PR vers `main`.

**Avant de revenir en arrière, il faut vérifier les contraintes ajoutées.** Une colonne devenue `NOT NULL` ou une nouvelle contrainte `CHECK` peut refuser les écritures de l'ancien code, qui ne connaît pas la colonne. Dans ce cas, le retour arrière est possible, mais certaines écritures échoueront jusqu'au correctif.

## 4. Quand c'est impossible

Le retour arrière ne répare rien quand la livraison a **supprimé ou renommé** ce que l'ancien code lit : `remove_column`, `remove_columns`, `drop_table`, `remove_reference`, `rename_column` ou `rename_table`. L'ancienne image démarre, puis échoue sur la première requête qui touche la colonne disparue.

La garde `test/guards/migration_rules_test.rb` empêche le cas le plus dangereux : recopier une colonne et la supprimer dans la même livraison, comme la PR #268 avec `teacher_profiles.material_id`. Une suppression seule reste permise, parce que l'image précédente ne lisait plus la colonne. Le retour arrière d'une livraison qui ne fait que supprimer reste donc sûr, **à une image près** : revenir deux livraisons en arrière ne l'est plus.

Si la suppression est déjà jouée et que l'ancien code est indispensable :

1. **Corriger en avant**, c'est-à-dire livrer un correctif sur le code actuel. C'est la voie par défaut.
2. **Restaurer la base** depuis une sauvegarde de nuit du VPS (ADR-0140, 7 jours gardés) ; si le serveur est perdu, depuis une copie reçue par e-mail (§10). Toutes les écritures faites depuis la sauvegarde sont perdues. Dans le terminal du serveur, en remplaçant `<dossier>` :

   ```bash
   docker exec lnclass-backup-1 ls /backups
   docker stop lnclass-app-1
   docker exec lnclass-backup-1 sh -c 'PGPASSWORD=$(cat /secrets/db_password) pg_restore -h db -U lnclass -d lnclass_production --clean --if-exists --single-transaction /backups/<dossier>/base.dump'
   docker run --rm -v lnclass_storage:/s -v lnclass_backups:/b:ro alpine:3.22 sh -c 'cp -a /b/<dossier>/files/. /s/ && chown -R 1000:1000 /s'
   docker start lnclass-app-1
   ```

   Quand Node sert (§8), arrêter et relancer aussi `lnclass-node-1`. Si Rails est arrêté, laisser `lnclass-app-1` de côté, puis relancer *Déploiement* avec le même SHA : les migrations manquantes sont rejouées.

   La quatrième commande remet les sons et images ; elle n'efface pas les fichiers plus récents. Procédure répétée le 2026-12-30 sur un Docker de test (base et fichiers revenus identiques), pas encore sur le serveur.

`down` dans une migration ne sert pas de retour arrière en production : aucune commande du déploiement ne le joue, et il ne rend pas les données supprimées (`RemoveMaterialIdFromTeacherProfiles#down` rajoute la colonne, mais la remplit par déduction).

## 5. Quand Railway met les déploiements en pause

Historique : Railway n'héberge plus Lnclass depuis le 2026-11-17 ; plus de pause de déploiement à gérer.

## 6. Quand une fusion ne déclenche aucun déploiement

Un push sur `Develop` ou `main` déploie, sauf s'il ne touche que de la documentation hors `docs/contenus/`. Après chaque livraison sur `main` :

1. **Vérifier le run** *Déploiement* dans l'onglet *Actions* : vert jusqu'au pas `/up`.
2. **S'il est rouge**, lire l'étape en échec. Sans preuve de l'arbre, la raison est écrite dans le journal et rien n'a été envoyé au VPS. Pour un secret manquant, voir [`configuration.md`](configuration.md) §1.
3. **S'il n'est pas parti**, le lancer à la main : *Run workflow* avec le SHA de la fusion (§2).

## 7. Avant chaque promotion vers `main`

- [ ] Les migrations de la livraison sont additives, ou chaque suppression porte sur une colonne que l'image en ligne ne lit plus (`bin/rails test test/guards/migration_rules_test.rb`).
- [ ] Le SHA en ligne est noté (dernier run vert du workflow *Déploiement* sur `main`) : c'est la cible du retour arrière en cas de problème.
- [ ] Après la fusion : le run *Déploiement* de `main` est vert, `/up` compris (§6).

## 8. Passer la production à l'application TypeScript, et revenir

> **Depuis le 2026-12-30, Node sert la production et Rails y est arrêté, pas supprimé.** Pour revenir : point 4.

Sur un serveur neuf, c'est éteint par défaut : tant que personne ne le demande, Rails sert et aucun conteneur Node n'existe.

1. **Avant la première fois** : poser les quatre secrets `LNCLASS_NODE_*` ([`configuration.md`](configuration.md) §1). L'image `lnclass-node` est construite sur le VPS à chaque déploiement, comme celle de Rails : rien à publier. Puis jouer la [répétition](../../js/trial/rehearsal/README.md) sur une copie de la vraie base.
2. **Aller** : *Actions › Déploiement › Run workflow*, branche `main`, `sert` = `node`. Garder le SHA déjà en ligne : rien d'autre ne change.
3. **Arrêter Rails**, une fois la bascule vérifiée : une autre exécution, même SHA, `sert` = `inchangé`, `rails` = `arrêté`. Rien n'est effacé : image, réglages et volumes restent. Les déploiements suivants le gardent arrêté ; `rails` = `allumé` le rallume sans lui rendre l'adresse.
4. **Revenir** : la même chose qu'à l'aller avec `sert` = `rails`, que Rails tourne ou non. À la main : `SERVED_BY=rails python3 -I script/hostinger/deployer.py deploy/hostinger/compose.yaml <sha>`.

Le journal donne la durée en secondes. Le choix reste dans le `.env` du serveur : les déploiements suivants le gardent (`sert` = `inchangé`).

- **Visiteurs pendant un redémarrage** : Caddy garde la demande jusqu'à 15 secondes au lieu de rendre une erreur, formulaires compris. Son propre redémarrage coupe le site environ 35 secondes, et Hostinger recrée tout le projet à chaque étape : compter **quatre coupures pour l'aller (3 minutes en tout)** et deux pour l'arrêt de Rails.
- **Aller refusé**, Rails garde l'adresse : un secret ou l'image manque, ou un conteneur n'est pas sain. Le journal ne dit « Rails sert toujours » qu'après l'avoir vérifié ; sinon il dit « personne ne sert », ou que Hostinger ne répond pas. Le `/up` de Node répond une erreur quand la base ne répond pas. Les clés de Node d'avant sont remises dans le `.env` du serveur ; si ce renvoi échoue, le journal le dit. Changer ces clés ne redémarre pas Rails.
- **Tâches programmées** : un seul côté les joue. Elles s'arrêtent d'un côté avant de partir de l'autre ; celles qui attendaient dans la file du côté arrêté y restent jusqu'à son retour.
- **Arrêt de Rails refusé**, rien n'est envoyé : Rails sert, la bascule n'est pas finie, une maintenance est en cours, ou Node n'est pas sain.
- **Au retour, Rails allumé** : l'adresse lui revient d'abord ; il redémarre ensuite une fois pour reprendre ses tâches, comme à un déploiement.
- **Au retour, Rails arrêté ou en panne** : il démarre d'abord ; quand il est sain, il reprend les tâches programmées, puis l'adresse. S'il ne devient pas sain, l'exécution s'arrête en rouge et Node sert toujours. Si Node a disparu en cours de route, Rails reçoit l'adresse.
- **Avant chaque démarrage de Node**, le conteneur `avant-node` (image de Rails) compare les clés des deux côtés, copie `public/assets` dans le volume `rails_assets` et, si Rails est arrêté, joue les migrations. Un échec arrête l'exécution en rouge ; le détail est dans `script/hostinger/journaux.py lnclass`. Node est coupé pendant ce temps, jusqu'à une minute environ, quand sa version ou ses tâches changent.
- **Déploiement en échec quand Node sert** : l'exécution finit en rouge et dit qui sert. Le script remet d'abord le Node précédent, avec sa version, ses clés et son `compose.yaml`. S'il ne repart pas, il démarre Rails (la version précédente, puis la nouvelle si la précédente n'est pas saine), lui donne l'adresse quand il est sain, puis les tâches programmées ; pour repasser à Node, refaire l'aller. Le site est coupé pendant ce temps. « Personne ne sert » : ni l'un ni l'autre n'est sain, ou un seul l'est sans avoir l'adresse ; lire les journaux tout de suite. « Sans tâches programmées » : aucun des deux ne les joue ; « à vérifier » : un envoi dit en échec a pu les retirer ou les rendre. Dans les deux cas, relancer avec `sert` égal au côté qui sert. En maintenance, rien n'est remis.
- **Restaurer sur un serveur neuf** : créer d'abord le rôle `lnclass_js` ([`role.sql`](../../js/apps/lnclass/deploy/role.sql)), car la sauvegarde porte ses droits et `pg_restore --single-transaction` s'arrêterait.

Mesuré en production le 2026-12-30, avec une sonde sur `/up` :

| Opération | Coupure du site |
|---|---|
| Aller ([run 52825556731](https://github.com/Lnclassapp/App.Lnclassapp/actions/runs/52825556731)) | de 19:41:34 à 19:44:39 UTC, en quatre fois |
| Arrêt de Rails ([run 52827349891](https://github.com/Lnclassapp/App.Lnclassapp/actions/runs/52827349891)) | deux fois 35 secondes environ |

Le retour à Rails n'a été joué que dans la [répétition](../../js/trial/rehearsal/README.md), sur une copie de la base (20 contrôles sur 20), jamais en production. Compter plusieurs minutes de coupure, et le faire à une heure creuse.

Les tests Rails ne sont plus rejoués tant que le code Rails ne change pas : la version de Rails qui revient est celle de la dernière suite Rails verte.

## 9. Ouvrir ou couper l'envoi des faits vers HQ

Node envoie à HQ (`lnclasshq.com`, l'application interne de l'équipe) les exercices donnés et terminés, les enseignants inscrits, les classes et les jours de séance. **Coupé par défaut**, et en production seulement : ni develop, ni les répétitions.

- **Ouvrir** : *Actions › Déploiement › Run workflow*, branche `main`, SHA déjà en ligne, `hq` = `ouvert`. Le site est coupé le temps d'un déploiement. Refusé, sans rien envoyer, si Rails sert ou si la version en ligne ne sait pas lire le secret.
- **Couper** : la même chose avec `hq` = `coupé`. Les faits du temps coupé ne sont pas perdus : ils se calculent depuis la base.
- **Ensuite**, chaque déploiement garde le réglage (`inchangé`). Un retour à Rails le coupe : après être repassé à Node, il faut le rouvrir.
- **Le secret** reste dans le volume `lnclass-hq_passage` de HQ, que Node lit en lecture seule. Il n'est ni dans le `.env`, ni dans GitHub.
- **Le volume de HQ a disparu** : Node continue de tourner, mais aucun nouveau déploiement ne démarre. Déployer avec `hq` = `coupé`, puis rouvrir une fois HQ revenu.
- **Vérifier** : `script/hostinger/journaux.py lnclass` ; `hq_facts` compte les faits envoyés, `hq_off` dit pourquoi rien ne part. Node lit le secret à son démarrage : après un `hq_off`, si HQ change son secret, ou après une restauration de la base de HQ, déployer avec `hq` = `coupé`, puis `ouvert`.

## 10. Restaurer depuis une copie reçue par e-mail

Pour un serveur perdu, ou pour l'essai demandé à l'installation ([configuration](configuration.md#copie-hors-du-serveur--copieyml)). La copie contient la base seule, sans sons ni images. Tout ce qui a été écrit depuis la copie est perdu, jusqu'à 7 jours.

1. **Réunir les parties.** Dans la boîte, chercher « Copie de sécurité de Lnclass ». Télécharger **toutes** les parties qui portent la même date et le même numéro (`lnclass-20261230-1767066300….partie-01-sur-03`, `…partie-02-sur-03`…), chacune une seule fois, dans un dossier vide.
2. **Déchiffrer.** Sur un ordinateur avec Docker, dans ce dossier. La clé est demandée à l'écran, elle ne reste pas dans l'historique :

   ```bash
   docker run --rm -it --network none -v "$PWD:/copie" -w /copie postgres:18 sh -c 'cat *.partie-* > tout.gpg && gpg --pinentry-mode loopback --status-file /tmp/etat -o base.dump -d tout.gpg && grep -q "^.GNUPG:. DECRYPTION_OKAY" /tmp/etat && pg_restore --list base.dump >/dev/null && echo "Copie lisible." || { rm -f base.dump; echo "REFUSÉ : ne pas restaurer."; }'
   ```

   « REFUSÉ » veut dire une partie manquante ou en double, une autre clé, ou un fichier qui ne vient pas de Lnclass. **Si la clé n'est pas demandée, s'arrêter** : le fichier n'a jamais été chiffré.

3. **Essayer dans une base jetable**, sans rien toucher en production :

   ```bash
   docker run -d --name essai-copie -e POSTGRES_PASSWORD=essai -v "$PWD:/copie:ro" postgres:18
   ```

   ```bash
   docker exec essai-copie sh -c 'until pg_isready -q -h 127.0.0.1; do sleep 1; done; createdb -U postgres essai && pg_restore -U postgres -d essai --no-owner --no-privileges --exit-on-error /copie/base.dump && psql -U postgres -d essai -c "select count(*) from users"'
   ```

   ```bash
   docker rm -f -v essai-copie
   ```

4. **Restaurer pour de vrai**, seulement si le serveur est perdu et qu'aucune sauvegarde de nuit ne reste. Sur un serveur neuf, créer d'abord le rôle `lnclass_js` (§8). Copier `base.dump` sur le serveur, arrêter l'application (§4), puis :

   ```bash
   docker cp base.dump lnclass-backup-1:/tmp/base.dump
   ```

   ```bash
   docker exec lnclass-backup-1 sh -c 'PGPASSWORD=$(cat /secrets/db_password) pg_restore -h db -U lnclass -d lnclass_production --clean --if-exists --single-transaction /tmp/base.dump'
   ```

   ```bash
   docker exec lnclass-backup-1 rm /tmp/base.dump
   ```

   Relancer ensuite *Déploiement* avec le SHA en ligne : les migrations manquantes sont rejouées.

5. **Effacer** `base.dump`, `tout.gpg` et les parties, de l'ordinateur et du serveur : `base.dump` contient les données des élèves en clair.

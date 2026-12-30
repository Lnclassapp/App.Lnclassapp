# Mettre l'application TypeScript en ligne pour l'essayer

**Rien n'est en ligne aujourd'hui.** Cette page sert le jour où le porteur dit oui.

C'est un projet Docker à part, `lnclass-js`, sur le même serveur que la production : sa base, ses secrets, ses personnes fictives. Le Caddy de la production envoie déjà `staging.lnclass.com` au nom `staging-app:8080`, que plus personne ne porte depuis la fin de Staging ([ADR-0158](../../../../docs/decisions/adr/0158-circuit-pr-production.md)). L'application prend ce nom : **aucun fichier de la production ni de Develop ne change.**

Pour la **production**, c'est autre chose : le service `node` de `deploy/hostinger/compose.yaml`, éteint par défaut ([`retour-arriere.md`](../../../../docs/guide/retour-arriere.md) §8). `role.sql` et `role.ts` lui servent.

## À décider par le porteur

1. **Oui à la mise en ligne**, sur le serveur de la production.
2. **L'adresse** : dans Cloudflare, créer l'enregistrement `staging`, à l'identique de `develop` (même type, même cible, proxy orange allumé).
3. **Le jour où l'on supprime tout.**

## Avant

- [ ] Le commit est poussé sur GitHub, ses contrôles sont verts. Note son SHA complet (40 caractères).
- [ ] `sh js/apps/lnclass/deploy/check.sh` ne signale rien. Il faut un ordinateur : depuis un téléphone, demande-le à une session Claude.
- [ ] Le Docker Manager ne montre ni `lnclass-essai` ni `lnclass-staging` : deux projets sous le même nom se partageraient les visites.
- [ ] Le serveur a 4 Go de disque et 3 Go de mémoire libres.

## Lancer

Dans hPanel : _VPS › Docker Manager › Compose_.

1. Nom du projet : `lnclass-js`.
2. Contenu : le **texte** de [`compose.yaml`](compose.yaml), copié en entier et collé tel quel. Hostinger attend ce texte, pas une adresse GitHub : l'adresse d'une page GitHub ne marche pas.
3. Variable : `REVISION=<SHA complet du commit>`, 40 caractères, d'un commit déjà poussé. Pas de nom de branche. Rien d'autre : le serveur tire lui-même ses secrets et les garde.

Le dépôt est public : aucun jeton n'est nécessaire. S'il devient privé, ajoute la variable `GH_DEPLOY_TOKEN`, un jeton GitHub en lecture seule sur ce dépôt. Elle ne sert qu'à `construction` et n'est jamais affichée.

Compte quelques minutes la première fois. Si Hostinger s'arrête avant la fin, relance : une construction finie n'est pas refaite.

Dans l'ordre : `secrets` et `construction`, puis `preparation`, puis `application`, enfin `lecons`, qui remplit le site déjà ouvert. Tous s'arrêtent une fois leur travail fini, sauf `application` et `db` : c'est normal.

## Lire les accès

Dans le Docker Manager, ouvre le journal de `preparation`. Les contacts et les codes n'y sont écrits **qu'une fois**, quand la base est créée.

- Lis-les tout de suite et garde-les hors du dépôt : la mise à jour suivante remplace ce journal.
- Comptes de l'équipe : connecte-toi tout de suite et ajoute l'application de double facteur que l'écran demande. Avant cela, le code seul suffit.
- Journal perdu, ou code oublié ? Les codes ne se relisent pas : tires-en d'autres (« Nouveaux codes », plus bas).
- Lis-les dans le panneau, pas avec une session Claude : un code n'a rien à faire dans une conversation.

## Les leçons

Ce sont les vraies leçons du dépôt, à la version nommée par `docs/contenus/VERSION` dans le commit de `REVISION`.

- `construction` les télécharge et vérifie leur empreinte : ligne `LECONS : …`.
- `lecons` les charge **pendant que le site tourne**, en quelques minutes la première fois. Coupé, il reprend où il en était. Son journal montre `[contenus] … leçon(s) examinée(s) …`.
- Une leçon dont le fichier a changé est remplacée en entier : les copies des élèves sur cette leçon sont perdues, ses devoirs en cours sont redonnés.
- **Ce qu'une personne a décidé à l'écran reste.** Une leçon archivée, ou un exercice remis en brouillon, n'est pas republié tant que le fichier de la leçon ne change pas. Une leçon écrite à l'écran avec le même nom, le même niveau, la même matière et la même série qu'une leçon du dépôt n'est pas remplacée : le journal la nomme, `[contenus] leçon écrite à l'écran et laissée en place : …`.
- Pendant le remplissage, un import de leçons à l'écran peut être refusé : réessaie quand `lecons` est arrêté.

Une fois les vraies leçons là, `lecons` fait encore trois choses, sans rien doubler d'un passage à l'autre. Son journal en dit une ligne chacune, `[essai] …`.

- **Les huit leçons fictives s'en vont.** Barycentre et Masse et poids sont remplacées par les vraies ; les autres sont archivées, jamais supprimées. Leurs devoirs et leurs séances de salle à venir passent sur une vraie leçon du même niveau et de la même matière. Une leçon fictive modifiée, ou republiée après coup, n'est plus touchée.
- **Des données d'essai arrivent, une seule fois** : douze élèves inventés, six dans la classe 3ème 1 de l'enseignant et six dans la 3ème 8, avec des copies des derniers jours, de l'échec au sans-faute. Ces élèves n'ont ni numéro ni code : personne ne se connecte avec.
- **Les notifications « nouvel exercice » et « résultat » s'allument**, sauf si l'équipe a déjà réglé une notification à l'écran. Un téléphone abonné en reçoit donc de vraies.

Une panne ne bloque pas le site. Cherche `LECONS ECHEC` dans le journal de `construction`, `EN PANNE` ou `LECONS ECHEC` dans celui de `lecons`, puis relance le projet. Une leçon qui n'a pas pu être chargée ou publiée compte comme une panne, et le journal la nomme. `lecons` réessaie seul trois fois.

## Vérifier

1. Journal de `construction` : `CONSTRUCTION OK <SHA>`. La ligne `POIDS DES PAGES` signale un contrôle à regarder, elle ne bloque pas.
2. `application` et `db` sont « healthy ». `lecons` finit par s'arrêter, sans `EN PANNE` dans son journal.
3. `node js/apps/lnclass/deploy/smoke.ts https://staging.lnclass.com` : huit lignes `ok`. Aucun code n'est demandé, rien n'est écrit. Depuis un téléphone, demande-le à une session Claude.
4. `https://lnclass.com/up` répond toujours, et la mémoire du serveur est normale.
5. Sur un téléphone : connecte-toi avec un des accès.

Une page 502 ? L'application démarre en quelques secondes. Si la page reste, lis le journal de `application`. Une adresse introuvable ? L'enregistrement Cloudflare manque.

## Le même site sur develop.lnclass.com

Un second projet, `lnclass-js-develop`, avec le même `compose.yaml` : ses propres base, secrets et accès. À côté de `REVISION`, quatre variables :

```
PROJET=lnclass-js-develop
NOM=Develop
SITE=develop.lnclass.com
WEB_ALIAS=develop-app
```

`develop-app` ne doit désigner qu'un seul site : **arrête** d'abord le projet Rails `lnclass-develop`, sans le supprimer. Ses données restent. Pour revenir en arrière, arrête `lnclass-js-develop` et redémarre `lnclass-develop`.

## Changer quelque chose

- **Nouvelle version** : remplace la valeur de `REVISION` par le SHA complet du nouveau commit, relance. Recolle aussi `compose.yaml` s'il a changé dans ce commit. Le serveur construit la nouvelle version à côté de celle qui tourne. Les données, les accès et les secrets restent.
- **Nouveaux codes** : pour tous les comptes affichés à la fois.
  1. Ajoute la variable `RENEW_CODES=1` à côté de `REVISION`, relance.
  2. Lis le journal de `preparation` et note les codes. Les contacts et les données ne changent pas.
  3. **Retire `RENEW_CODES`**, garde `REVISION`, relance : `preparation` dit `base déjà prête, rien n'a changé`. Oubliée, la variable change encore les codes à la mise à jour suivante.

  Les anciens codes ne marchent plus, ces comptes sont déconnectés de tous les téléphones, et l'équipe ajoute de nouveau son double facteur.
- **Retour arrière** : remets l'ancien SHA dans `REVISION`, relance. La version précédente est gardée sur le serveur, elle n'est pas reconstruite. La base, elle, ne revient pas en arrière.
- **Base remise à neuf** : supprime le projet, efface la base dans le terminal du serveur (il s'ouvre dans le navigateur, depuis la page du VPS dans hPanel), puis relance. **Tout ce qui a été saisi est perdu**, `preparation` affiche de nouveaux accès.

  ```
  docker volume rm lnclass-js_pgdata
  ```

### Quand le schéma de la base change

Il n'y a pas de migration automatique. `preparation` note dans la base l'empreinte du `schema.sql` qui l'a créée, et la compare à chaque passage.

- **Même schéma** : la base sert telle quelle. Comptes, codes et données restent.
- **Schéma différent** : `preparation` s'arrête sur `PREPARATION ECHEC : schema.sql a changé…`. Elle n'a rien écrit, les comptes et les codes sont intacts. La nouvelle `application` ne démarre pas : l'adresse peut répondre 502. `RENEW_CODES=1` n'y change rien.

Deux sorties :

1. **Garder les données** : remets l'ancienne `REVISION`, relance. Le site revient comme avant.
2. **Prendre la nouvelle version** : « Base remise à neuf », ci-dessus.

Pour le savoir avant de relancer, compare les deux commits : si rien ne s'affiche, le schéma est le même.

```
git diff --stat <ancien SHA> <nouveau SHA> -- js/packages/db/src/generated/schema.sql
```

**Sauvegarde : aucune.** Les données sont fictives. N'y mets jamais une vraie personne.

**L'assistant du suivi des contacts est éteint** : il demande une clé OpenRouter payante, qui n'est pas dans ce projet.

## Arrêter et tout supprimer

- **Arrêter** : _Stop_ sur `lnclass-js`. L'adresse répond 502, la production ne bouge pas.
- **Supprimer** : _Delete_ sur le projet. Puis, dans le terminal du serveur, vérifie que les données sont parties :

  ```
  docker volume ls --filter name=lnclass-js
  docker volume rm lnclass-js_code lnclass-js_fichiers lnclass-js_pgdata lnclass-js_secrets
  ```

  `pgdata` et `secrets` partent ensemble : la base ne s'ouvre plus sans son mot de passe.

- Retire l'enregistrement `staging` de Cloudflare.
- Sur le téléphone : désinstalle l'application et efface les données du site.

## Risques pour la production

| Risque      | Ce qui protège                                                                                                                   | Reste                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Processeur  | Priorité 16 fois plus basse que la production ; un cœur au plus par service                                                      | Un serveur déjà chargé rend l'essai lent                                                         |
| Mémoire     | Plafonds : 768 Mo pour l'application, 512 Mo pour la base, 512 Mo pour `lecons`, 1,5 Go pendant la construction (735 Mo mesurés) | Jusqu'à 2,8 Go pendant une mise à jour                                                           |
| Données     | Ni le `.env`, ni la base, ni un secret de la production ; pas d'accès au Docker du serveur                                       | —                                                                                                |
| Réseau      | Aucun port publié ; la base n'a pas Internet ; l'application voit Caddy et l'application de Develop, comme Develop               | —                                                                                                |
| Paquets npm | Versions figées, scripts d'installation coupés, compte sans droits, code en lecture seule une fois servi                         | L'application peut appeler Internet : les notifications en ont besoin                            |
| Disque      | Deux versions gardées, les autres effacées ; journaux plafonnés à 10 Mo par conteneur                                            | Environ 550 Mo par version, plus les images Docker : supprimer le projet et ses volumes les rend |
| Visiteurs   | Fermé aux moteurs de recherche ; les accès sont tirés au hasard sur le serveur                                                   | L'adresse est publique : n'importe qui peut ouvrir les pages publiques et s'inscrire             |

**Si la production souffre** : arrête `lnclass-js`. Il n'y a rien à défaire ailleurs.

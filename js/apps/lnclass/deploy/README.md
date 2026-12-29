# Mettre l'application TypeScript en ligne pour l'essayer

**Rien n'est en ligne aujourd'hui.** Cette page sert le jour où le porteur dit oui.

C'est un projet Docker à part, `lnclass-js`, sur le même serveur que la production : sa base, ses secrets, ses personnes fictives. Le Caddy de la production envoie déjà `staging.lnclass.com` au nom `staging-app:8080`, que plus personne ne porte depuis la fin de Staging ([ADR-0158](../../../../docs/decisions/adr/0158-circuit-pr-production.md)). L'application prend ce nom : **aucun fichier de la production ni de Develop ne change.**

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
2. Contenu : [`compose.yaml`](compose.yaml), tel quel.
3. Variable : `REVISION=<SHA complet du commit>`. Rien d'autre : le serveur tire lui-même ses secrets et les garde.

Compte quelques minutes la première fois. Si Hostinger s'arrête avant la fin, relance : une construction finie n'est pas refaite.

Dans l'ordre : `secrets` et `construction`, puis `preparation`, puis `application`. Les trois premiers s'arrêtent une fois leur travail fini : c'est normal.

## Lire les accès

Dans le Docker Manager, ouvre le journal de `preparation`. Les contacts et les codes n'y sont écrits **qu'une fois**, quand la base est créée.

- Lis-les tout de suite et garde-les hors du dépôt : la mise à jour suivante remplace ce journal.
- Comptes de l'équipe : connecte-toi tout de suite et ajoute l'application de double facteur que l'écran demande. Avant cela, le code seul suffit.
- Journal perdu, ou code oublié ? Les codes ne se relisent pas : tires-en d'autres (« Nouveaux codes », plus bas).
- Lis-les dans le panneau, pas avec une session Claude : un code n'a rien à faire dans une conversation.

## Vérifier

1. Journal de `construction` : `CONSTRUCTION OK <SHA>`. La ligne `POIDS DES PAGES` signale un contrôle à regarder, elle ne bloque pas.
2. `application` et `db` sont « healthy ».
3. `node js/apps/lnclass/deploy/smoke.ts https://staging.lnclass.com` : huit lignes `ok`. Aucun code n'est demandé, rien n'est écrit. Depuis un téléphone, demande-le à une session Claude.
4. `https://lnclass.com/up` répond toujours, et la mémoire du serveur est normale.
5. Sur un téléphone : connecte-toi avec un des accès.

Une page 502 ? L'application démarre en quelques secondes. Si la page reste, lis le journal de `application`. Une adresse introuvable ? L'enregistrement Cloudflare manque.

## Changer quelque chose

- **Nouvelle version** : change `REVISION`, relance. Le serveur construit la nouvelle version à côté de celle qui tourne. Les données, les accès et les secrets restent.
- **Nouveaux codes** : pour tous les comptes affichés à la fois.
  1. Ajoute la variable `RENEW_CODES=1` à côté de `REVISION`, relance.
  2. Lis le journal de `preparation` et note les codes. Les contacts et les données ne changent pas.
  3. **Retire `RENEW_CODES`**, garde `REVISION`, relance : `preparation` dit `base déjà prête, rien n'a changé`. Oubliée, la variable change encore les codes à la mise à jour suivante.

  Les anciens codes ne marchent plus, ces comptes sont déconnectés de tous les téléphones, et l'équipe ajoute de nouveau son double facteur.
- **Retour arrière** : remets l'ancien SHA dans `REVISION`, relance. La version précédente est gardée sur le serveur, elle n'est pas reconstruite. La base, elle, ne revient pas en arrière.
- **Base remise à neuf** : à faire quand le journal de `preparation` dit `ATTENTION : schema.sql a changé`, car une base déjà prête n'est jamais modifiée. Supprime le projet, efface la base dans le terminal du serveur (il s'ouvre dans le navigateur, depuis la page du VPS dans hPanel), puis relance. Tout ce qui a été saisi est perdu, `preparation` affiche de nouveaux accès.

  ```
  docker volume rm lnclass-js_pgdata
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

| Risque      | Ce qui protège                                                                                                     | Reste                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Processeur  | Priorité 16 fois plus basse que la production ; un cœur au plus par service                                        | Un serveur déjà chargé rend l'essai lent                                                         |
| Mémoire     | Plafonds : 768 Mo pour l'application, 512 Mo pour la base, 1,5 Go pendant la construction (735 Mo mesurés)         | Jusqu'à 2,8 Go pendant une mise à jour                                                           |
| Données     | Ni le `.env`, ni la base, ni un secret de la production ; pas d'accès au Docker du serveur                         | —                                                                                                |
| Réseau      | Aucun port publié ; la base n'a pas Internet ; l'application voit Caddy et l'application de Develop, comme Develop | —                                                                                                |
| Paquets npm | Versions figées, scripts d'installation coupés, compte sans droits, code en lecture seule une fois servi           | L'application peut appeler Internet : les notifications en ont besoin                            |
| Disque      | Deux versions gardées, les autres effacées ; journaux plafonnés à 10 Mo par conteneur                              | Environ 450 Mo par version, plus les images Docker : supprimer le projet et ses volumes les rend |
| Visiteurs   | Fermé aux moteurs de recherche ; les accès sont tirés au hasard sur le serveur                                     | L'adresse est publique : n'importe qui peut ouvrir les pages publiques et s'inscrire             |

**Si la production souffre** : arrête `lnclass-js`. Il n'y a rien à défaire ailleurs.

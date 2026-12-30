# Mettre l'essai en ligne

**Rien n'est en ligne aujourd'hui.** Cette page sert le jour où le porteur dit oui.

L'essai est un projet Docker à part, `lnclass-essai`, sur le même serveur que la production : sa base, ses secrets, ses élèves fictifs. Le Caddy de la production envoie déjà `staging.lnclass.com` au nom `staging-app:8080`, que plus personne ne porte depuis la fin de Staging ([ADR-0158](../../../docs/decisions/adr/0158-circuit-pr-production.md)). L'essai prend ce nom : **aucun fichier de la production ne change.**

## À décider par le porteur

1. **Oui à la mise en ligne**, sur le serveur de la production.
2. **L'adresse** : `staging.lnclass.com`. Elle a peut-être été retirée de Cloudflare avec Staging. Si oui, le porteur la recrée : même enregistrement que `develop.lnclass.com`, proxy orange allumé.
3. **Les contacts et codes** des deux élèves fictifs. Inventés, jamais ceux d'une vraie personne, jamais écrits dans le dépôt.
4. **Le jour où l'on supprime tout.**

## Avant

- [ ] Le commit est poussé sur GitHub et son contrôle « Essai JS » est vert. Note son SHA complet (40 caractères).
- [ ] `sh js/trial/deploy/check.sh` ne signale rien.
- [ ] Le Docker Manager ne montre plus de projet `lnclass-staging` : deux projets sous le même nom se partageraient les visites.
- [ ] Le serveur a 3 Go de disque et 1,5 Go de mémoire libres.

## Lancer

Dans hPanel : _VPS › Docker Manager › Compose_. Une session Claude Code peut faire la même chose avec le connecteur Hostinger, après le oui.

1. Nom du projet : `lnclass-essai`.
2. Contenu : [`compose.yaml`](compose.yaml), tel quel.
3. Variables :

   ```
   REVISION=<SHA complet du commit>
   TRIAL_PINS=<contact 1>:<code 1>,<contact 2>:<code 2>
   ```

   Contact : 8 à 15 chiffres. Code : 4 chiffres. Ceux du dépôt sont refusés.

Compte quelques minutes la première fois : le serveur télécharge les images et construit l'app. Si Hostinger s'arrête avant la fin, relance : une construction finie n'est pas refaite.

## Vérifier

1. Journal de `construction` : `CONSTRUCTION OK <SHA>`.
2. `essai` et `db` sont « healthy ».
3. `https://staging.lnclass.com/up` répond `{"status":"ok"}`.
4. `https://lnclass.com/up` répond toujours, et la mémoire du serveur est normale.
5. Sur un téléphone, avec le **second** élève : connecte-toi, rends un exercice en mode avion, remets le réseau, attends « Envoyée ». Le premier élève reste neuf pour le porteur.
6. Donne au porteur l'adresse et les codes du premier élève, hors du dépôt. Son guide : [`../README.md`](../README.md).

Une page 502 ? L'app met une dizaine de secondes à démarrer. Si la page reste, lis le journal de `essai`. Une adresse introuvable ? L'enregistrement Cloudflare manque.

## Lire les mesures

Redémarre `essai`, puis lis son journal : il affiche un tableau par téléphone (réussi, raté, non mesuré). Avec une session : `python3 -I script/hostinger/journaux.py lnclass-essai 60`.

## Changer quelque chose

- **Nouvelle version** : change `REVISION`, relance. Les copies et les mesures restent. Si [`schema.sql`](../api/src/infrastructure/schema.sql) a changé, supprime d'abord le volume `lnclass-essai_pgdata` : **copies et mesures sont alors perdues**, relis-les avant.
- **Nouveaux codes** : change `TRIAL_PINS`, relance. Rien d'autre n'est effacé.

## Arrêter et tout supprimer

- **Arrêter** : _Stop_ sur `lnclass-essai`. L'adresse répond 502, la production ne bouge pas.
- **Supprimer** : _Delete_ sur le projet. Puis, dans le terminal du serveur, vérifie que les données sont parties :

  ```
  docker volume ls --filter name=lnclass-essai
  docker volume rm lnclass-essai_code lnclass-essai_pgdata lnclass-essai_secrets
  ```

- Retire l'enregistrement Cloudflare s'il a été créé pour l'essai.
- Sur le téléphone : désinstalle l'app et efface les données du site.

## Risques pour la production

| Risque      | Ce qui protège                                                                                                              | Reste                                                                |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Processeur  | Priorité 16 fois plus basse que la production ; un cœur au plus pour construire, un demi pour l'app et un demi pour la base | —                                                                    |
| Mémoire     | 256 Mo pour l'app, 256 Mo pour la base, 1 Go pendant la construction                                                        | Un serveur déjà plein                                                |
| Données     | Ni le `.env`, ni la base, ni un secret de la production ; pas d'accès au Docker du serveur                                  | —                                                                    |
| Réseau      | Aucun port publié ; la base n'a pas Internet ; l'app voit Caddy et l'app de Develop, comme Develop aujourd'hui              | —                                                                    |
| Paquets npm | Versions figées, scripts d'installation coupés, compte sans droits, code en lecture seule une fois servi                    | L'app peut appeler Internet                                          |
| Disque      | Journaux plafonnés à 10 Mo par conteneur                                                                                    | Environ 0,5 Go par version construite : supprimer le projet les rend |

**Revenir en arrière** : arrêter `lnclass-essai`. Il n'y a rien à défaire ailleurs.

## Pourquoi construire sur le serveur

Hostinger lance des images, il n'en construit pas. `construction` télécharge donc l'archive publique du commit exact et la construit dans un volume : ni compte de registre, ni workflow autorisé à publier. La contrepartie : 1 à 3 minutes de processeur, à basse priorité.

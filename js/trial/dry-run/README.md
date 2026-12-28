# Essai à blanc sur les vrais secrets

**But** : vérifier que Node relit 100 % des cartes d'activation et des secrets de double facteur, sur une copie jetable de la base.
Seuls des nombres sortent.

**Accord du porteur obligatoire, le jour même.** Rien ne s'exécute sur les tables de production : elles sont copiées une fois, en lecture seule.

## Ce qui se passe

`server.sh` fait tout, en moins d'une minute, et détruit la copie à la fin, même après une panne ou un Ctrl-C.

1. Il démarre un PostgreSQL temporaire : sans port ouvert, sans Internet, données en mémoire vive et jamais sur le disque.
2. Il copie 8 tables par `pg_dump`, puis retire les noms, les numéros et les adresses IP.
3. Il demande à Rails ses trois clés de chiffrement. Elles passent d'un processus à l'autre : ni écran, ni fichier, ni historique.
4. Il lance `dry-run.mjs`, en lecture seule, qui rend **une ligne JSON**.
5. Il détruit la copie et vérifie qu'il n'en reste rien.

`secret_key_base` n'est pas demandé : rien dans la base ne permet de le vérifier.

## Avant

Sur ton poste, depuis `js/` :

```
pnpm --filter @lnclass/trial-dry-run test
pnpm --filter @lnclass/trial-dry-run build
sha256sum trial/dry-run/dist/dry-run.mjs trial/dry-run/server.sh
```

- [ ] Le porteur a dit oui aujourd'hui.
- [ ] Envoie `dry-run.mjs` et `server.sh` dans un même dossier du serveur ; `sha256sum` y rend les mêmes empreintes.
- [ ] Le serveur a 2 Go de mémoire libre (`free -m`), et l'image Node : `docker pull node:26-alpine`.
- [ ] Choisis une heure calme : Rails démarre une seconde fois, quelques secondes.

## Lancer

`docker ps` donne les deux noms de conteneurs. Avec le compte qui a le droit d'utiliser Docker :

```
bash server.sh <conteneur de la base> <conteneur de l'application>
```

N'ajoute ni `-x` ni redirection : la ligne JSON se lit à l'écran.

## Lire le résultat

| `status`                      | Sens                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `ok` (sortie 0)               | Tout est lu, et Node réécrit chaque code de carte à l'identique                                           |
| `unreadable` (sortie 1)       | Au moins une valeur illisible ou d'une forme inattendue : voir les compteurs. Règle d'arrêt de la phase 0 |
| `nothing_to_check` (sortie 1) | Copie vide : l'essai ne prouve rien                                                                       |
| `error` (sortie 1)            | Panne : l'étape et un code, sans message, car un message peut citer une donnée                            |

Raisons d'une valeur illisible : `format` (pas du chiffré de Rails), `key` (clé inconnue), `tag` (mauvaise clé ou contenu abîmé), `text` (déchiffré, mais pas du texte).

Dans `readings`, un nombre sous 5 s'écrit `<5`, et les petits groupes vont dans `autres`.

- `weekly_students` : 8 dernières semaines complètes. Si `last_computed_week` est plus ancienne, les zéros ne veulent rien dire.
- `student_devices` : nombre d'élèves, sur 8 semaines. Chrome cache la vraie version d'Android ; seule celle du navigateur est sûre.

## Après, le même jour

`server.sh` doit finir par « copie détruite ». Vérifie toi-même ; les trois commandes ne rendent rien :

```
docker ps --all --quiet --filter name=essai-a-blanc
docker network ls --quiet --filter name=essai-a-blanc
docker volume ls --quiet --filter name=essai-a-blanc
```

- [ ] Efface les deux fichiers du serveur.
- [ ] Note la ligne JSON et la date dans la fiche du chantier.

S'il reste quelque chose : `docker rm --force --volumes essai-a-blanc-node essai-a-blanc-base`, puis `docker network rm essai-a-blanc`.

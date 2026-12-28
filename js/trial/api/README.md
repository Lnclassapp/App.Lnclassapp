# Serveur de l'essai

Un seul serveur Hono : il sert la PWA **et** l'API, à la même adresse. Il a sa propre base, avec des élèves fictifs. Jetable.
Le contrat des routes est dans [`../contract/src/index.ts`](../contract/src/index.ts).

## Lancer en local

```bash
cd js/trial/api
node src/reset.ts                      # crée la base lnclass_trial et la remplit (efface tout)
TRIAL_INSECURE=1 TRIAL_SECRET=un-secret-local-de-32-caracteres-ou-plus \
  STATIC_DIR=<dossier de la PWA construite> node src/server.ts
```

Comptes locaux : `0700000001` / `2580` (Awa) et `0700000002` / `1470` (Koffi).

| Commande                       | Rôle                                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `pnpm test`                    | Tests, sur une base PostgreSQL créée puis détruite (`DATABASE_URL` choisit le serveur)        |
| `node src/reset.ts`            | Recrée tout. Refuse une base dont le nom ne commence pas par `lnclass_trial` ou `api_`        |
| `node src/reset.ts --if-empty` | Pour le démarrage du conteneur : remplit une base vide, garde les copies et les mesures sinon |
| `node src/reports.ts`          | Affiche les mesures reçues : réussi, raté ou non mesuré, par téléphone                        |

## Réglages

| Variable                   | Rôle                                                                                                                                                                                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`             | Par défaut `lnclass_trial` en local                                                                                                                                                                                                                                  |
| `TRIAL_SECRET`             | Obligatoire, 32 caractères au moins, stable : en changer déconnecte tout le monde et fait refuser les copies en attente                                                                                                                                              |
| `PORT` ou `TRIAL_API_PORT` | 4100 par défaut                                                                                                                                                                                                                                                      |
| `STATIC_DIR`               | La PWA construite. Absent : l'API seule                                                                                                                                                                                                                              |
| `TRIAL_PINS`               | `contact:code,contact:code` : Awa puis Koffi, code à 4 chiffres. Lu par `reset.ts` ; changer la valeur puis relancer `--if-empty` change les codes sans rien effacer. Contacts et codes du dépôt refusés : un code n'a que 4 chiffres, un contact inconnu le protège |
| `TRUST_PROXY=1`            | Derrière Caddy seulement. Sans lui, tous les visiteurs partagent la même limite d'essais                                                                                                                                                                             |
| `NODE_ENV=production`      | Refuse de démarrer avec un code public du dépôt, `TRIAL_TOOLS` ou `TRIAL_INSECURE`                                                                                                                                                                                   |
| `TRIAL_INSECURE=1`         | Cookie sans `Secure`, pour les tests en http sur localhost                                                                                                                                                                                                           |
| `TRIAL_TOOLS=1`            | Monte `/trial/*` (ci-dessous)                                                                                                                                                                                                                                        |

Démarrage en ligne : `node src/reset.ts --if-empty && node src/server.ts`. Sonde : `GET /up`.

## Ce qui change par rapport à Rails

- **Pas de pause après 3 copies** : la page « Mesures » en rend des centaines. Pas d'abonnement, de médaille ni de devoir non plus.
- 120 envois par minute et par élève (30 en Rails), pour la même raison. 1 200 avec `TRIAL_TOOLS=1`.
- `GET /copies` rend les 2 000 dernières copies : au-delà, une copie ancienne paraîtrait perdue.

Le reste suit `sync_offline_copy.rb` : jeton du paquet vérifié, lot refusé si le compte a changé, recorrection par le serveur, heures bornées, un seul enregistrement par copie.

## Sécurité

- Session : cookie `__Host-trial`, `HttpOnly`, `Secure`, `SameSite=Lax`. La base n'a que son empreinte. Expire après 30 jours sans visite.
- Toute écriture doit porter `Origin` ou `Sec-Fetch-Site` de la même adresse, sinon 403 `cross_site`. Pas de CORS.
- Essais de code : 5 par quart d'heure et 20 par jour par contact, 30 par quart d'heure par adresse IP. En base, sous forme d'empreintes.
- Les pages n'exécutent que les scripts du build. Les scripts écrits dans `index.html` sont autorisés par leur empreinte, calculée au démarrage : **après un nouveau build, relance le serveur**.
- Le journal n'a ni contact, ni code, ni cookie, ni adresse IP. Un rapport de mesures ne dit pas quel élève l'a envoyé.

## Provoquer des coupures (`TRIAL_TOOLS=1`)

- `POST /trial/fault` `{"mode":"none"|"before"|"after"|"random"}` : coupe la connexion avant tout traitement, ou après l'écriture mais avant la réponse. En plus : `rate` (part coupée en `random`, 0,5) et `times` (nombre d'envois visés).
- `GET /trial/copies` : toutes les copies reçues. `POST /trial/clear` : les efface.

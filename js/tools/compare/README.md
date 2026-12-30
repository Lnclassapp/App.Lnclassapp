# Comparateur : le Rails de référence et l'app Node

Prouve qu'une route portée répond comme Rails : mêmes droits, même contenu, mêmes lignes écrites en base.

```bash
# depuis js/, avec Node 26
bash tools/compare/seed/build.sh                                  # une fois : la base de référence (15 s)
node tools/compare/run.ts --lot blog                              # toutes les routes d'un lot, tous les rôles
node tools/compare/run.ts --path /students --role student         # une adresse, un rôle (répétables)
node tools/compare/run.ts --method POST --path /session --role visitor
node tools/compare/run.ts --lot blog --role student --screens     # avec Chromium : captures 390 et 1440 px
node tools/compare/run.ts --stop                                  # arrête le Rails partagé
```

Résultat : code 1 s'il y a un écart, et deux fichiers dans `$LNCLASS_RESULTS` (par défaut `ref/resultats/<lot>/` du dossier de travail) : `resultat.md`, une table par lot puis les écarts ligne à ligne, et `resultat.json`, complet. `-` : dans Rails seul ; `+` : dans Node seul.

| Sorte                                                    | Ce qui diffère                                                                                                                                                                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `statut`, `page`                                         | la réponse de l'API ; celle de l'adresse de la page (`ok`, `connexion`, `→ /adresse`, `403`, `404`, `422`…). `panne` : un appel resté sans réponse lisible (adresse invalide, connexion coupée) ; les autres appels continuent |
| `titre`, `titres`, `texte`, `liens`, `champs`, `lecteur` | ce qu'une personne lit et peut toucher ; `lecteur` : `aria-label` et `alt`                                                                                                                                                     |
| `courant`                                                | l'entrée de menu ou l'étape marquée `aria-current`                                                                                                                                                                             |
| `message`                                                | le message d'une écriture ou ses erreurs ; une erreur que Rails montre sous un champ et que Node ne renvoie pas, ni en phrase, ni par le code dont l'écran la tire (`SAID_BY_CODE`)                                            |
| `corps`                                                  | le JSON d'une écriture, d'un cadre ou d'une route `json`, quand Rails répond aussi en JSON                                                                                                                                     |
| `base`                                                   | les lignes ajoutées, modifiées ou effacées ; ids, jetons et heures à 5 s près ne comptent pas                                                                                                                                  |
| `octets`                                                 | un fichier, un JSON, un XML                                                                                                                                                                                                    |
| `espaces`                                                | un blanc en plus ou en moins entre deux mots : à regarder, sans faire échouer                                                                                                                                                  |

**500 des deux côtés.** Deux pannes ne prouvent rien : ces appels sont comptés à part, jamais parmi les identiques, et listés dans `resultat.md`. Ils ne font pas échouer.

**`corps`.** Seuls les champs envoyés par Rails sont cherchés chez Node : un champ que Node ajoute n'est pas un écart. Ne comptent pas : un `id` numérique (interne), `errors` et `flash` (déjà vus par `message`), l'origine du serveur, une valeur signée (`…--<empreinte>`), un jeton tiré au hasard de même forme, une heure à 5 s près.

**Comment.** Deux copies de la base, une par application, remises à l'état de départ après chaque requête. Les fichiers envoyés (photos, pièces jointes) suivent : chaque copie a les siens (`lib/files.ts`). Rails est lancé une seule fois pour toutes les exécutions et s'arrête seul après 20 minutes ; l'app Node est propre à chaque exécution, donc plusieurs lots se comparent en même temps. « Maintenant » vaut toujours le 16 décembre 2026, 10 h 30 (`settings.env`). Aucune application n'est modifiée. Une tâche `ActiveStorage::PurgeJob` posée par Rails compte comme l'effacement qu'elle fera, si le fichier n'est plus attaché.

- **Node** : `node src/server/main.ts` ; ses pages demandent `pnpm build` d'abord (le rendu vient de `dist/`). Autre commande : `LNCLASS_NODE_COMMAND`.
- **Adresses essayées** : `lib/samples.ts` (les siennes, celles d'un autre, brouillon, archive, inconnue). Rôles : `lib/roles.ts` ; un rôle inconnu, dans une action ou `--role`, arrête tout. Comptes : [`seed/README.md`](seed/README.md).
- **Écritures** : chaque route est essayée sans saisie, par chaque rôle. Les vraies saisies s'ajoutent dans `actions/<lot>.ts`, avec les noms de champs de Rails ; `json` seulement si l'API en attend d'autres. `session[pin]` devient `{ pin }` ; `answers[…]`, `marks[…]` et `entries[…]` gardent leur nom : leurs clés sont des numéros, pas des champs.
- **Réponses d'une copie** : Rails nomme `answers[<id interne>]`, Node `answers[<rang>]` ; les deux se lisent `answers[n° <ordre dans la page>]`.
- **Captures** (`--screens`) : toute page entière dont le statut est le même des deux côtés, refus compris ; le port y est remplacé par 3000 dans les textes, les champs et les liens.
- **Écart voulu** : une ligne dans `accepted.json` : `{ "path", "kind", "contains"?, "line"?, "with"?, "action"?, "reason" }`, au plus étroit. `contains` : un morceau de la ligne ; `line` : la ligne entière ; `with` : l'autre ligne qui doit aussi être en écart (`- Bronze` avec `+ Bronze` : déplacé, pas disparu) ; `action` : le nom de la seule saisie visée, ou une liste de noms, où `null` est l'envoi sans saisie.
- **Preuve de l'outil** : `--self` compare Rails à lui-même (aucun écart) ; `--altered`, à un Rails faussé (tout est vu).

Limites : les autres tâches de fond posées par Rails sont notées (`jobs`) mais pas comparées ; un bloc chargé après la page (`frame`) n'est comparé que par ses droits et son JSON, ou avec `--screens` dans sa page ; un formulaire refusé n'est pas photographié ; un QR code porte encore le port ; un envoi de fichier ne se décrit pas dans `actions/`.

Tests : `pnpm exec vitest run` ; ceux qui demandent la base de référence ou Chromium (`test/*.browser.test.ts`), avec `LNCLASS_BROWSER=1`.

## Relecture

Règle 2 de la feuille de route : Rails relit ce que Node écrit.

```bash
node tools/compare/cross-read.ts            # depuis js/ ; demande la base de référence
node tools/compare/cross-read.ts --faults   # seulement les 9 fautes posées exprès, que Rails doit voir
```

Le code de Node écrit dans une copie jetable : les saisies de `actions/`, les envois de fichiers (`cross-read/uploads.ts`) et des scénarios sans écran, joués par les vrais dépôts (`apps/lnclass/test/cross-read/`). Rails charge ensuite chaque ligne écrite par son modèle (`rails/cross_read.rb`) : colonnes, colonnes chiffrées, JSON, heures, validations, associations. Un scénario peut rendre la valeur en clair que Rails doit retrouver (secret du double facteur). Lancé à la main, avant chaque bascule : la base de référence n'existe pas en CI.

Ce qui fait échouer :

- une ligne illisible, refusée, ou une table jamais relue ;
- une table où le code de Node insère, sans ligne insérée : modifier une ligne de la graine ne suffit pas ;
- une colonne chiffrée ou en JSON que Node n'a jamais remplie. Exceptions, avec leur raison : `NOT_INSERTED` et `NOT_WRITTEN` (`cross-read/tables.ts`) ; une exception devenue inutile échoue aussi ;
- une heure, de n'importe quelle colonne, qui n'est à la microseconde ni un instant que Node a envoyé pendant l'étape (`record-instants.ts` les note ; ceux des mesures de santé, que le serveur écrit seul à la minute, valent pour toute la course), ni celle de la graine, ni l'heure réelle.

Les autres colonnes que Node n'a jamais remplies sont affichées, sans faire échouer.

Limites : une heure posée par PostgreSQL (`CURRENT_TIMESTAMP`) n'est vérifiée qu'à 20 minutes près ; une heure fausse qui tombe sur un autre instant envoyé dans la même étape, même dans un `WHERE`, passe ; une heure que Node calcule mal avant de l'envoyer (une échéance d'une mauvaise durée) passe aussi, car on compare avec ce que Node a envoyé, pas avec ce que Rails aurait calculé ; les heures rangées dans un JSON ne sont pas vérifiées ; Node n'écrit que des millisecondes.

En CI, `test/written-tables.test.ts` relit le code : une table écrite par Node et absente de `cross-read/tables.ts` fait échouer. `test/coverage.test.ts` prouve le compte des manques.

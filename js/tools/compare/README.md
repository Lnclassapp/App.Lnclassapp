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

| Sorte                                                    | Ce qui diffère                                                                                              |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `statut`, `page`                                         | la réponse de l'API ; celle de l'adresse de la page (`ok`, `connexion`, `→ /adresse`, `403`, `404`, `422`…) |
| `titre`, `titres`, `texte`, `liens`, `champs`, `lecteur` | ce qu'une personne lit et peut toucher ; `lecteur` : `aria-label` et `alt`                                  |
| `message`                                                | le message d'une écriture ou ses erreurs                                                                    |
| `base`                                                   | les lignes ajoutées, modifiées ou effacées ; ids, jetons et heures à 5 s près ne comptent pas               |
| `octets`                                                 | un fichier, un JSON, un XML                                                                                 |
| `espaces`                                                | un blanc en plus ou en moins entre deux mots : à regarder, sans faire échouer                               |

**Comment.** Deux copies de la base, une par application, remises à l'état de départ après chaque requête. Rails est lancé une seule fois pour toutes les exécutions et s'arrête seul après 20 minutes ; l'app Node est propre à chaque exécution, donc plusieurs lots se comparent en même temps. « Maintenant » vaut toujours le 16 décembre 2026, 10 h 30 (`settings.env`). Aucune application n'est modifiée.

- **Node** : `node src/server/main.ts` ; ses pages demandent `pnpm build` d'abord (le rendu vient de `dist/`). Autre commande : `LNCLASS_NODE_COMMAND`.
- **Adresses essayées** : `lib/samples.ts` (les siennes, celles d'un autre, brouillon, archive, inconnue). Rôles : `lib/roles.ts`. Comptes : [`seed/README.md`](seed/README.md).
- **Écritures** : chaque route est essayée sans saisie, par chaque rôle. Les vraies saisies s'ajoutent dans `actions/<lot>.ts`, avec les noms de champs de Rails ; `json` seulement si l'API en attend d'autres.
- **Écart voulu** : une ligne dans `accepted.json` : `{ "path", "kind", "contains"?, "reason" }`.
- **Preuve de l'outil** : `--self` compare Rails à lui-même (aucun écart) ; `--altered`, à un Rails faussé (tout est vu).

Limites : les tâches de fond posées par Rails sont notées (`jobs`) mais pas comparées ; un bloc chargé après la page (`frame`) n'est comparé que par ses droits, ou avec `--screens` dans sa page ; un envoi de fichier ne se décrit pas dans `actions/`.

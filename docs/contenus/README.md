# Contenus pédagogiques — version figée

Les leçons de Lnclass vivent dans le dépôt public [`Lnclassapp/App.Lnclassapp-contenus`](https://github.com/Lnclassapp/App.Lnclassapp-contenus) (ADR-0134, chantier `contenus-depot-dedie`) : leçons, leçons à reprendre, progressions DPFC, prompts de rédaction et leur mode d'emploi. L'application ne versionne que **la version** des leçons relues qu'elle lit (`VERSION`). Depuis le 2026-12-15 (ADR-0134 §8), les leçons elles-mêmes sont **téléchargées** à cette version, sans jeton, dans `lecons-traitees/`, qui n'est plus suivi par Git. Elles sont lues par Develop et les environnements de PR au déploiement, le jeu standard, la démo, la CI et `bin/apercu-lecon`.

| Fichier | Rôle |
|---|---|
| `VERSION` | Dépôt, SHA, date, nombre de fichiers et empreinte des leçons ; écrit par l'outil, jamais à la main |
| `lecons-traitees/<niveau>-<série>/<matière>/*.json` | Ignoré par Git : `lecons/` du dépôt de contenus à la version de `VERSION`, téléchargé par `bin/setup`, la CI et l'image Docker |
| [`chaine-des-lecons.md`](chaine-des-lecons.md) | Les pièges de l'application (import, contrôle, rendu, CI) relevés par les lots de rédaction ; leurs choix pédagogiques sont dans `decisions-pedagogiques/` du dépôt de contenus |

## Règles

- **Télécharger les leçons** (poste, session) : `ruby script/contenus/synchroniser.rb --telecharger`. Rien n'est fait si le dossier correspond déjà à `VERSION` ; un dossier changé à la main ou d'une autre version est remplacé.
- **On ne corrige jamais une leçon ici.** On la corrige dans le dépôt de contenus (skill `/lecon`, PR vers `main`), puis on monte de version.
- **Monter de version** : dans une PR applicative vers `Develop`, depuis un clone propre du dépôt de contenus au SHA voulu :

  ```bash
  ruby script/contenus/synchroniser.rb ../App.Lnclassapp-contenus           # valide chaque leçon, remplit le dossier, écrit VERSION
  ruby script/contenus/synchroniser.rb ../App.Lnclassapp-contenus --forcer  # seulement pour revenir à une version plus ancienne
  ```

  Une seule leçon refusée par `script/contenus/valider.rb` et rien n'est écrit. La PR ne contient que `VERSION` ; la CI la traite comme du code.
- **Contrôler une leçon** : `ruby script/contenus/valider.rb <fichier>`, depuis l'application (il lit les règles du domaine), quel que soit le dépôt du fichier.
- **Production** : jamais par ce dossier ; `/publier-prod` prépare, un membre de l'équipe importe dans Imports, en création seule.

Les deux progressions lues par des tests (Physique-Chimie, SVT) sont des fixtures : `test/fixtures/files/contenus/`.

# Répétition de la bascule, sur une copie de la vraie base

**But** : jouer Rails → Node → Rails → Node sur une copie jetable de la vraie base, avec les vraies clés, sur le serveur, avant la vraie bascule. Il n'y a pas de terminal sur le serveur : un projet Docker temporaire, `lnclass-repetition`, est envoyé par GitHub, suivi par son journal, puis détruit.

**Accord du porteur obligatoire, le jour même.** Le journal est **public** : il ne contient que des étapes, des durées et des nombres. Un compte entre 1 et 4 s'écrit `<5`.

## Lancer

_Actions › Répétition › Run workflow_, branche `main`, avec le SHA complet de Node à essayer (sur `Develop` ou `main`) :

1. `essai` : publie l'image, contrôle les clés, les migrations et le nom du projet. N'envoie rien au serveur.
2. `repeter` : la répétition. Comptée en minutes, 30 au plus ; le run peut durer davantage si l'API de Hostinger répond mal.
3. `nettoyer` : si un run dit que le projet est encore là, ou s'il a été annulé.

**Ne pas supprimer le projet dans hPanel**, sauf si le run dit qu'il est « vide » : l'image de Rails de la production pourrait partir avec lui (voir plus bas).

Avant la première fois :

- [ ] Les quatre secrets `LNCLASS_NODE_*` sont posés ([`configuration.md`](../../../docs/guide/configuration.md) §1). S'il en manque un, le run donne son nom et s'arrête.
- [ ] Après un premier `essai`, qui échoue sur « image absente ou privée », le paquet `lnclass-node-repetition` est rendu public sur GitHub (_Packages_). L'image contient le code de l'application, sans clé ni donnée : **vérifier d'abord que le dépôt est lui-même public**. S'il est privé, ne pas rendre le paquet public, et ne pas lancer la répétition.
- [ ] Le serveur a 3,7 Go de mémoire libre et une sauvegarde de moins de deux jours. Sinon la répétition s'arrête seule.
- [ ] Heure creuse, et aucun déploiement pendant ce temps.

## Ce qui se passe

| Étape du journal                                   | Ce qu'elle prouve                                                                             |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `reseau-ferme`                                     | La copie ne peut joindre personne ; sinon tout s'arrête                                       |
| `sauvegarde`, `rails-demarre`                      | La sauvegarde de la nuit se restaure, et Rails démarre dessus                                 |
| `cartes`, `seconds-facteurs`                       | Node relit toutes les cartes et tous les secrets de double facteur écrits par Rails           |
| `codes-secrets`                                    | Les codes personnels ont une forme que Node connaît ; les codes eux-mêmes ne se vérifient pas |
| `sessions`, `connexion-rails`                      | Un même cookie ouvre la même session des deux côtés                                           |
| `pages-rails`, `pages-node`, `…-retour`            | L'accueil d'un compte de chaque sorte, choisi par le programme et jamais nommé                |
| `bascule-vers-node`, `retour-a-rails`, `seconde-…` | La durée de chaque bascule                                                                    |
| `ecrit-node-lu-rails`, `ecrit-rails-lu-node`       | Ce que l'un écrit, l'autre le lit                                                             |
| `lignes-avant`, `lignes-apres`, `taches-node`      | Aucune table n'a perdu de lignes ; les tâches de Node tournent                                |
| `fin`                                              | Le verdict. `cause=` donne un mot d'une liste fermée, jamais le message de l'erreur           |

## Pourquoi c'est sans danger pour la production

- **Elle n'est jamais jointe.** Le projet lit la dernière sauvegarde, en lecture seule. Il n'a ni le mot de passe de la base, ni le réseau, ni la prise de Docker de la production.
- **Rien ne sort.** Le réseau est fermé : ni notification, ni e-mail, ni HQ, ni IA. Ces clés ne sont d'ailleurs pas données.
- **La suppression n'emporte rien d'autre.** Hostinger peut effacer les images d'un projet supprimé, et l'image de Rails n'existe que sur le serveur. Le projet est donc d'abord remplacé par un projet vide, qui ne nomme que l'image jetable ; il n'est supprimé qu'une fois ce remplacement vu dans la liste des conteneurs. Sinon, il reste, et le run le dit. Le projet ne possède aucun volume. Un projet qui porte déjà ce nom fait tout refuser, et un run ne supprime que le sien.
- **La copie vit en mémoire vive**, sous plafond ; si le serveur manque de mémoire, c'est elle qui tombe d'abord.
- **La copie s'arrête seule 50 minutes après son départ**, même si GitHub et Hostinger ne répondent plus. Les conteneurs arrêtés gardent les clés dans leurs réglages, comme ceux de la production, jusqu'à `nettoyer`.
- **L'image essayée ne peut pas être servie.** Elle est publiée sous un autre nom que `lnclass-node`, le seul que le déploiement connaît. Le code qui tient les clés est celui de `main` ; `Develop` ne fournit que l'image.

## Ce que la répétition ne prouve pas

- Le passage de l'adresse publique par Caddy, les notifications, les e-mails et l'IA.
- Les fichiers envoyés (images, copies) : le volume n'est pas monté.
- La charge : une personne à la fois.
- Une page ouverte sous Node avant un retour ne peut plus écrire dans Rails tant qu'elle n'est pas rechargée : c'est voulu.

L'image essayée (environ 700 Mo) peut rester sur le disque du serveur après la répétition.

## Tests

`pnpm --filter @lnclass/trial-rehearsal test` (PostgreSQL dans `DATABASE_URL`) sème des noms, numéros et codes reconnaissables, puis les cherche dans toute la sortie, réussite et pannes. Les règles du projet Docker, du lanceur et du workflow : `test/config/hostinger_repetition_test.rb`, `test/script/hostinger/repetition_test.py`, `test/guards/repetition_workflow_test.rb`.

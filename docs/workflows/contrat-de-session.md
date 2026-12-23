# Contrat de session

> Ce que respecte toute session lancée par une autre. Origine : 23 sessions sur 123 bloquées sur une question entre le 26/09 et le 5/11/2026.

## 1. Zéro question en fin de session

Une session finit sur un résultat, ou sur un blocage décrit. Jamais sur « je continue ? ».

| Situation | Ce que fait la session |
|---|---|
| Elle a ouvert une PR | Elle la surveille d'office jusqu'à ce qu'elle soit verte |
| Une décision **qui se défait** manque (libellé, ordre, rendu, détail de test) | Elle applique l'option prudente et l'écrit dans la PR, sous « Choix faits ». Rien d'autre à tenir : le porteur lit la PR, et dit s'il veut autre chose |
| Une décision **qui ne se défait pas** manque (droits, données, sécurité, texte engageant, dépense) | Elle s'arrête sur ce seul point, l'écrit dans `## Questions ouvertes` de la fiche avec sa recommandation, et termine le reste |
| Il manque un accès ou un secret | Elle nomme la variable en une ligne et continue sans elle, sans simuler |

## 2. Les questions ouvertes

Avant de lancer des lots, l'orchestrateur pose toutes les questions bloquantes en **un seul** `AskUserQuestion`, avec une option recommandée. Les lots qui n'en dépendent pas partent.

Chaque jour à 12 h (heure d'Abidjan), la boîte de décisions lance `script/docs/a_trancher` et pose au porteur au plus 4 questions, les plus anciennes d'abord. La réponse s'écrit dans la fiche et la case se coche.

**`## À trancher` est fermé** : les journaux des anciens chantiers en gardent, la boîte les vide, personne n'en ajoute.

## 3. Secrets : dans l'environnement, jamais dans le chat

Ni token, ni PIN, ni code dans un message, un fichier, un commit, une PR ou une fiche. Seule exception : le code à usage unique décrit dans [`CLAUDE.md`](../../CLAUDE.md).

Les secrets sont des **variables de l'environnement cloud Claude Code** (barre de titre de la session, menu de l'environnement, *Edit*) :

| Variable | Sert à |
|---|---|
| `LNCLASS_TEAM_CONTACT`, `LNCLASS_TEAM_PIN` | Se connecter avec un compte équipe |

Les comptes élève, enseignant et direction de recette sont publics (PIN `2468`, [`docs/recette/README.md`](../recette/README.md)) : on ne les redemande pas.

## 4. Écrire à une session (côté porteur)

- **Une intention par message.**
- **Un `/goal` que la session peut atteindre seule** : « PR #481 fusionnée dans Develop », pas « déployé sur main ».
- **`/goal clear` seul dans son message.**
- **Ce qu'on attend, pas comment.**

# Fiche — Travailler dans une fenêtre, sans quitter la page

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | en attente — le porteur garde l'interface actuelle pour le moment (2026-12-29) |
| **Ouvert le** | 2026-12-29 |
| **Poids** | normal |

> **En attente.** Décision du porteur, le 2026-12-29 : on garde l'interface actuelle, et on n'ouvre une fenêtre que si elle est strictement nécessaire. Rien n'a été codé. Aucun lot ne démarre sans un nouveau oui du porteur ; la suite de la fiche garde l'idée telle qu'elle était prévue.

## Problème

Mots du porteur (dictés le 2026-12-29, abrégés) : « Je souhaiterais qu'on recharge moins la page. Une fenêtre qui prend pratiquement tout l'espace, où on peut travailler ; on la ferme et on continue le travail. Par exemple, dans la modification du profil. Ça fait moins de clics. »

Précisé le même jour, maquette à l'appui : la fenêtre ne recouvre pas tout. Sur ordinateur, « tu laisses la barre de côté et la barre du haut, et tu prends juste le centre, juste l'espace nécessaire ». On y ouvre aussi une matière, un niveau, une leçon ou un exercice, avec « des retours dans la fenêtre », « pour éviter d'avoir plusieurs rechargements ».

## Ce qui existe

- Des fenêtres s'ouvrent déjà par-dessus la page, et la page se met à jour dessous.
- Il manque : la grande taille, le bouton Retour du téléphone, une adresse à partager, et l'alerte avant de perdre une saisie.
- Compté dans le code, à confirmer à l'écran :

| Geste | Aujourd'hui | Avec la fenêtre |
|---|---|---|
| Changer son nom | 4 clics, puis retour | 3 clics, puis fermer |
| Changer photo, nom et numéro | 8 clics, puis retour | 5 clics, puis fermer |

## Proposition

**Une seule grande fenêtre, la même partout.**

- **Taille** : tout l'écran au téléphone. Sur ordinateur (1024 px et plus), le centre seulement, et juste la hauteur nécessaire : le menu de gauche et la barre du haut restent visibles et utilisables.
- **Retour dans la fenêtre** : un lien ouvert depuis la fenêtre y remplace le contenu ; « Retour » ramène à l'étape d'avant.
- **Repères fixes** : le titre et la croix en haut, le bouton principal en bas, toujours visibles. Le profil fait exception : chaque rubrique (photo, nom, numéro, code) a son propre bouton « Enregistrer », et n'enregistre qu'elle.
- **Fermer** : la croix, la touche Échap ou le bouton Retour. Un clic à côté ne ferme plus une grande fenêtre de saisie.
- **Saisie protégée** : « Quitter sans enregistrer ? », seulement si un champ a changé.
- **Après « Enregistrer »** : la fenêtre se ferme et la liste se met à jour, à la même hauteur. Le profil reste ouvert et confirme.
- **Adresse** : chaque étape a la sienne, et le bouton Précédent du navigateur recule d'une étape. Rechargée ou partagée, elle montre le même écran en page entière.
- **Jamais deux grandes fenêtres** l'une sur l'autre. Une petite confirmation peut se poser dessus.

Dans le profil, changer son numéro ou son code demande toujours le code actuel.

**Fenêtre ou page ?** En fenêtre, ce qui est court : profil, matière, niveau, aperçu d'une leçon, exercice. En page, ce qui se partage et se lit longtemps : la classe et la leçon entière, ouverte par « Ouvrir la leçon » depuis l'aperçu.

Ordre : profil, puis matière, niveau, leçon et exercice, puis annonces, écoles de l'enseignant, écrans de l'équipe.

## Critères d'acceptation

1. Étant donné une grande fenêtre ouverte au téléphone, quand on touche Retour, alors elle se ferme et la page est à la même hauteur.
2. Étant donné un champ modifié, quand on ferme, alors l'écran demande « Quitter sans enregistrer ? » ; sans modification, il ferme sans demander.
3. Étant donné une fenêtre ouverte, quand on recharge, alors le même écran s'affiche en page entière.
4. Étant donné une erreur ou une coupure de réseau, quand on enregistre, alors la fenêtre reste ouverte et garde la saisie.
5. Étant donné le profil, quand on change son nom, alors la page dessous ne change pas et le nouveau nom s'y affiche.
6. Étant donné un écran de 390 px clavier ouvert, quand on saisit, alors le titre et la croix restent visibles, et le bouton d'enregistrement s'atteint sans fermer le clavier.
7. Étant donné une liste de l'enseignant ou de l'équipe, quand on y crée ou modifie un élément, alors la liste se met à jour sans changer de page.
8. Étant donné une fenêtre ouverte sur ordinateur, quand on regarde la page, alors le menu de gauche et la barre du haut sont visibles, et un clic dessus change de page.
9. Étant donné une fenêtre où l'on a ouvert un second écran, quand on touche « Retour » ou Précédent, alors l'écran d'avant revient dans la fenêtre.
10. Étant donné un exercice commencé dans la fenêtre, quand on la ferme, alors l'écran demande confirmation.

## Hors périmètre

Restent des pages : la classe, la leçon entière et la fiche de révision, les listes, les accueils et tableaux de bord, la fiche d'un élève, le changement de classe, la connexion, les liens partagés, le blog et l'impression.

## Risque

- **Toutes les fenêtres partagent les mêmes pièces** : le lot 0 peut en casser d'autres. Il est donc livré seul et vérifié sur chaque fenêtre existante.
- **Application Android** : elle ouvre certaines adresses à sa façon. À essayer sur un vrai téléphone avant de livrer le lot 0.
- **Décision à remplacer** : l'[UDR-0071](../../decisions/udr/0071-annonces.md) veut le formulaire d'annonce en page, faute de place dans une petite fenêtre au téléphone.

## Lots

Ordre : 0 seul, puis 1 et 6, **essai par le porteur**, puis 2 à 5 ensemble. Chemins dans `js/apps/lnclass/`, sauf `config/`.

### Lot 0 — La grande fenêtre et tous les textes · en attente
- **Fichiers** : `src/web/components/{modal,frame,action-form}.tsx`, `src/web/lib/{modal-context,dialog,use-action,navigation-hooks}.ts`, `src/web/styles/app.css`, `test/web/shared/`, `config/locales/` (textes des lots 0 à 5), UDR nouvelle
- **Dépend de** : —
- **Critères** : 1, 2, 3, 4, 6, 8, 9

### Lot 1 — Le profil · en attente
- **Fichiers** : `src/web/screens/identity/profile*`, `src/web/screens/profile-modals-helper.ts`, `src/web/components/{account-menu,navigation}.tsx`, `src/web/lib/navigation.ts`
- **Dépend de** : lot 0
- **Critères** : 5

### Lot 2 — Les annonces · en attente
- **Fichiers** : `src/web/screens/communication/authored-messages/`, `src/web/screens/teams/homes/show.tsx`, `src/web/screens/teams/schools/header.tsx`, `src/server/api/communication/authored-messages.routes.ts`
- **Dépend de** : lot 1 essayé, accord sur l'UDR-0071
- **Critères** : 7

### Lot 3 — Les écoles de l'enseignant · en attente
- **Fichiers** : `src/web/screens/school/teacher-schools/`
- **Dépend de** : lot 1 essayé
- **Critères** : 7

### Lot 4 — Les formulaires de l'équipe · en attente
- **Fichiers** : `src/web/screens/teams/{revision-campaigns,announcement-illustrations}/`, `src/web/screens/teams/billing/{card-cancellations,cashboxes}/`, `src/web/screens/catalog/courses/role-actions.tsx`, et leurs routes dans `src/server/api/`
- **Dépend de** : lot 1 essayé
- **Critères** : 7

### Lot 5 — Agrandir les fenêtres existantes · en attente
- **Fichiers** : `src/web/screens/teams/content-window.tsx`, `src/web/screens/teams/articles/`, `src/web/screens/teams/schools/edit.tsx`
- **Dépend de** : lot 1 essayé
- **Critères** : 6

### Lot 6 — Matière, niveau, leçon et exercice · en attente
- **Fichiers** : `src/web/screens/catalog/{courses,level-pages,material-pages,series-pages}/`, `src/web/screens/classroom/{classrooms,classroom-courses,student-classrooms,student-homes,teacher-homes}/`, `src/web/screens/assessment/`
- **Dépend de** : lot 0
- **Critères** : 9, 10

## Choix faits

À revoir si le porteur le souhaite.

- **Taille sur ordinateur** : le centre, sans recouvrir le menu ni la barre du haut. Remplace « presque tout l'écran », premier souhait.

## Questions ouvertes

- [ ] 2026-12-29 · Le formulaire d'annonce passe-t-il en fenêtre, contre la décision du 3 octobre ? — options : oui, il reste une page ; recommandé : oui, après l'essai du profil sur téléphone

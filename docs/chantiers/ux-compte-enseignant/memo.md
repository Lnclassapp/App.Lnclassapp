# Memo — UI/UX du compte enseignant

| | |
|---|---|
| **Type de cycle** | feature (lots feature, bugfix et retouche) |
| **Statut** | cadrage |
| **Ouvert le** | 2026-12-05 |
| **Branche** | une par lot : `feature/ux-enseignant-<lot>`, `fix/…`, `retouche/…` |
| **Programme** | — |

---

## Le problème

Audit en captures du 2026-12-05, jeu standard local, compte enseignant de recette, 18 écrans à 390 px et 1440 px, thème clair et sombre. Rien de cassé côté technique (aucun défilement horizontal, aucune clé non traduite, aucune erreur console, thème sombre correct), mais le parcours enseignant affiche des chiffres contradictoires, des compteurs sans levier et des blocs mal placés.

### Majeurs

1. **Suivi d'un devoir** (`/classrooms/:id/assignments/:id`) : « 13 / 40 faits », « 27 en retard », mais la case « Pas encore » vaut 0 (elle ne compte que les élèves ayant fait le devoir sans médaille). Liste des 40 élèves entière, sans « Voir plus ».
2. **Accueil** (`/teachers`) « À suivre » : chaque classe affiche « N élèves en retard sur 11 exercices » (Tle D : 40/40), tout en orange, sans action ni priorité.
3. **Classe** (`/classrooms/:id`) : un enseignant de maths voit en tête les devoirs de Français et d'Histoire-Géo de ses collègues. Règle métier à trancher par le porteur.
4. **Classe** : le bloc « Inscrire vos élèves » (code, WhatsApp, lien, QR) occupe le haut même pour une classe pleine.
5. **Classe** : « 40 en retard · 0 à jour » en orange, compteur sans levier.
6. **Liste Cours** (`/courses`) : toutes les leçons affichent « LEÇON 1 » ; page d'environ 10 000 px à 390 px, sans regroupement par niveau (jeu de données ou code : à vérifier au lot 4).

### Mineurs

- Accueil 390 px : titres tronqués (« Vecteurs éga… ») par les badges Bronze/Or.
- Tuile « Inviter » rangée dans la grille des niveaux de « Fiches de cours ».
- « Maths » et « Mathématiques » selon l'écran.
- Avatar « MT » blanc sur l'accueil mobile, orange ailleurs ; en double sur ordinateur (barre du haut + barre latérale).
- Retours incohérents : « Inviter un collègue » revient à « Classes », « Mon profil » à « Accueil », alors qu'on vient de « Mon compte ».
- Choix des classes (`/teachers/classrooms`) : chaque carte répète « 6ème · 1 classe » puis « 6ème ».
- Classe : « Chercher un élève » sans placeholder ; sur ordinateur les filtres de médaille sont coupés (« Diam… ») sans indice de défilement.
- Fiche élève : point en trop après le numéro masqué ; grande zone vide « Fait seul » avant « Gérer ».
- Mon profil : un seul établissement cité alors que l'enseignant en a deux.

## Pour qui

Teacher, à chaque visite : ouvrir l'accueil, voir quoi relancer, suivre une classe et un devoir, retrouver une leçon.

## Pourquoi maintenant

Les chiffres contradictoires du suivi d'un devoir (constat 1) font douter l'enseignant de toute la plateforme ; les compteurs orange sans levier (2, 5) occupent le haut des deux écrans les plus vus.

## Lots proposés

1. **Accueil enseignant** (feature) : « À suivre » orienté action, titres lisibles, « Inviter » hors de la grille.
2. **Écran Classe** (feature) : inscription repliée dans ⋮ si la classe a des élèves, ordre des devoirs, compteur reformulé, recherche et filtres.
3. **Suivi d'un devoir** (bugfix) : compteur « Pas encore », liste avec « Voir plus ».
4. **Liste des cours** (feature) : numérotation des leçons, regroupement par niveau.
5. **Retouches** (retouche) : libellés, retours, avatar, placeholder, point en trop, profil.

## Ordre imposé (consigne du porteur, 2026-12-05)

1. Décisions ouvertes en un seul échange.
2. Pour chaque écran touché : maquette HTML statique fidèle au design system, avant/après, à 390 px et sur ordinateur, envoyée en images ; validation écran par écran.
3. Chaque validation consignée dans `journal.md` (date, écran, variante), en UDR si c'est une décision d'interface.
4. Seulement ensuite, les lots `executant-lot`, chacun sur sa maquette validée. Aucun code applicatif avant.

## Hors périmètre

- Écrans élève, direction et équipe.
- Nouvelles données ou nouveaux calculs de progression au-delà du compteur « Pas encore ».
- Refonte du design system.

## Questions encore ouvertes

Voir `journal.md`, `## À trancher`.

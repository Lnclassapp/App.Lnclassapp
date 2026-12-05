# Journal — ux-compte-enseignant

## 2026-12-05

- Audit en captures reçu (18 écrans, 390 px et 1440 px, clair et sombre) ; dossier du chantier créé.
- Consigne du porteur : maquettes validées écran par écran avant tout lot.
- Décisions du porteur :
  - Écran Classe : l'enseignant ne voit **que les devoirs de ses matières** (ceux des collègues disparaissent de son écran). Règle de lecture, donc UDR au lot 2.
  - Ordre : 1 Accueil → 2 Classe → 3 Suivi d'un devoir → 4 Cours → 5 Retouches restantes.
  - **Les écrans enseignant suivent les mêmes règles que ceux de l'élève** (UDR « Écrans minimalistes, style Wave », skill `ecrans-wave`) : une chose de valeur par écran, jamais de section vide, fond gris et cartes blanches groupées, listes plates à valeur à droite, 3 éléments puis « Voir plus (n) », écrans intérieurs avec flèche retour et grand titre.
  - Retouches fondues dans le lot de leur écran ; lot 5 réduit à ce qui n'a pas d'écran de lot (profil, retours de « Mon compte », fiche élève, choix des classes).

- Accueil, consignes du porteur (2026-12-05) : ordre des sections 1 Classes, 2 Niveaux (fiches de cours), 3 Annonces, 4 Cette semaine (3 devoirs ou exercices de l'enseignant, puis « Voir plus »), 5 Historique (3 devoirs de plus de 8 jours, puis « Voir plus ») ; ancienne barre de navigation gardée ; nouveau format de liste des classes à tester ; médailles retirées. Puis : « Cette semaine » retirée ; « Historique » contient les exercices et devoirs de la semaine (3, puis « Voir plus »). Ordre final : Classes, Niveaux, Annonces, Historique. Puis : carte d'annonce identique à celle de l'élève (carrousel, audio, croix) ; sur téléphone, titres de section masqués (Mes classes, Fiches de cours, Annonces, Historique), gardés sur ordinateur. Maquette : `maquettes/accueil.html`. Validation section par section en cours.

## Validations d'écrans

| Date | Écran | Variante retenue | UDR |
|---|---|---|---|

## À trancher

- Croix des annonces sur l'accueil enseignant : l'UDR-0077 §3.1 la refuse (lecture seule, le masquage est à l'élève). La maquette « identique à l'élève » la montre : à confirmer par le porteur ; sans réponse, le lot 1 garde la carte de l'élève sans la croix.

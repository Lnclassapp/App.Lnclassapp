# Standard UI/UX de Lnclass — proposition (2026-12-10)

> Demande du porteur : « un standard UI/UX que tous les écrans doivent respecter ». Ce texte rassemble les règles déjà décidées (UDR, skill `ecrans-wave`, composants `ui_*`) et celles que l'audit du 2026-12-10 ([`rapport.md`](rapport.md)) a montrées nécessaires.
> **Statut : proposition.** Il devient opposable une fois promu en UDR (« standard UI/UX ») à la fusion d'une branche, et repris dans la skill `test-ecrans` comme grille de contrôle. Les règles marquées ✳ amendent une UDR existante : elles attendent l'arbitrage du porteur.
> Pour l'élève, la skill `ecrans-wave` reste plus stricte que ce standard et prime en cas d'écart.

## 1. La coque (en-tête, barre latérale, barre basse)

1. **Une coque par rôle, la même sur tous ses écrans à partir de `lg`.** Rien n'apparaît, ne disparaît ou ne bouge d'un écran à l'autre, sauf le mode concentré (séance d'exercice, UDR-0087). ✳ (amende UDR-0173 §3 pour l'élève et accueil-enseignant-actions §3.4 pour l'enseignant)
2. **La barre latérale n'est jamais redessinée** quand rien n'y change, et garde son défilement (barre persistante, rapport §1.3).
3. L'entrée active porte `aria-current="page"` ; une page imbriquée la déclare par `content_for :nav_key`.
4. Sous `lg` : barre basse pour la direction et l'équipe, aucune pour l'élève et l'enseignant (UDR-0084 §3.3, inchangé).
5. La coque ne coûte pas plus de **2 requêtes SQL**, sans dépendre du contenu de la page.

## 2. La page

1. Une page = **une tâche principale**, nommée par son titre (`ui_page_header`), titre d'onglet « Page · Espace · Lnclass » (UDR-0054).
2. Tout écran de 2e niveau commence par **le même retour** (`ui_back_link`), au même endroit.
3. **Une seule action principale** pleine, en bleu de marque ; les autres en contour ou dans le menu ⋮.
4. Fond gris, cartes blanches groupées, listes plates, marges `px-gutter` (16 px à 390 px), largeur `max-w-page`.
5. Le sous-titre dit chaque information **une fois** (pas de « Tle D · Tle · D »).

## 3. Listes, tableaux, filtres, onglets

1. **Sous `md`, jamais de tableau** : une liste en cartes (nom, 1 à 2 informations, statut, ⋮). Le tableau commence à `md`, 7 colonnes au plus ; une cellule longue est résumée (« 15 classes »).
2. **Au plus 3 filtres visibles** ; au-delà, un bouton « Filtres (n) » ouvre une feuille. Les filtres et l'onglet actif sont **dans l'URL** (`turbo_action: "advance"`) : partageables, rejoués par le retour.
3. Onglets et puces qui défilent : **fondu de bord** et élément actif ramené dans la vue ; au-delà de 5 onglets sous `md`, un menu « Onglet : … ».
4. « Voir plus (n) » : 3 éléments sur les écrans de l'élève (Wave) ; 10 sur une liste de travail (classe, établissements, imports).

## 4. Détail : page ou panneau de lecture

Un détail s'ouvre en **panneau de lecture** (URL changée, retour navigateur = fermer, URL directe = page entière) **si et seulement si** : il est consulté depuis une liste, se lit en moins d'un écran, ne contient pas de formulaire long, et l'écran fait au moins `lg`. Sinon, c'est une page. Jamais de panneau pour une séance d'exercice, un paiement, un import de fichier, une inscription. Tableau des cas : rapport §1.4.

## 5. États

| État | Règle |
|---|---|
| Vide | Élève : la section n'existe pas (Wave). Autres rôles : `ui_empty_state`, une phrase et une action. |
| Chargement | Squelette **de la hauteur du contenu attendu** ; au-delà de 3 s, une phrase (« Toujours en cours… ») ; jamais un squelette éternel. |
| Erreur | `ui_error_state` avec « Réessayer » ; jamais une section qui disparaît en silence. |
| Hors ligne | Bandeau « Hors ligne » du shell (élève, enseignant) ; une action impossible le dit. |
| Envoi | Le bouton dit ce qu'il fait (`data-turbo-submits-with`) ; retour par un toast. |

## 6. Texte

Tout passe par I18n (`t(".key")`), en français, tutoiement pour l'élève, vouvoiement pour les adultes. Dates courtes (« lun. 5 oct. »), nombres au format français, un libellé = un sens dans toute l'application.

## 7. Accessibilité

1. Cibles tactiles **≥ 44 px** sous `sm` (boutons `md` compris).
2. Contraste AA dans les deux thèmes ; aucun sens porté par la seule couleur.
3. Focus visible ; Échap ferme toute surcouche ; le focus revient au déclencheur ; le retour navigateur ne perd jamais l'utilisateur.
4. Rien d'animé sous `prefers-reduced-motion`.

## 8. Thème sombre

Chaque écran est vérifié en sombre : aucun fond clair résiduel, aucune icône invisible ; seules les couleurs des tokens (`@theme`), jamais une couleur en dur. Le choix du thème est à **une seule place** pour tous les rôles ✳.

## 9. Vitesse perçue

1. Le clic réagit en moins de 150 ms (préchargement au survol, barre de progression avancée, `aria-busy`).
2. Le changement de page ne fait pas clignoter la coque (coque stable, barre persistante, transition de vue sur le seul contenu).
3. Pas de N+1 ; une page courante sous 20 requêtes SQL ; un cadre différé réserve sa place.

## 10. Preuve demandée à toute PR qui touche un écran

1. Captures 390 px et ordinateur, clair et sombre, menus ouverts (CLAUDE.md), envoyées au porteur.
2. La grille ci-dessus cochée par la skill `test-ecrans` : 0 défilement horizontal, 0 cible < 44 px à 390 px, 0 erreur console, 0 clé manquante.
3. Pour un écran de l'élève : la checklist `ecrans-wave`.

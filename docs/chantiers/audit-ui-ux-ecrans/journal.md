# Journal — audit-ui-ux-ecrans

## 2026-12-10

- Staging et Develop injoignables depuis la session (proxy : hôte inaccessible). Audit fait en local : Ruby 3.4, PostgreSQL, `bin/jeu-standard --reset` (377 s), serveur de développement.
- `LNCLASS_TEAM_CONTACT` et `LNCLASS_TEAM_PIN` absentes de cette session (posées par le porteur en cours de route ; une nouvelle session les recevra). Compte équipe de développement local utilisé à la place, second facteur de développement, rien recopié.
- Mesures de navigation (Playwright, 1440 × 900, préchargement au survol), journal SQL du serveur, films à 1366 × 768 avec 600 ms de latence simulée.
- 31 écrans × 6 = 186 captures, envoyées au porteur, non commitées.
- La skill `anthropic-skills:lnclass-design-system` n'est pas disponible dans la session : grille appliquée = skill `test-ecrans`, `ecrans-wave`, UDR, composants `ui_*`.
- Demande du porteur en cours de session : un standard UI/UX pour tous les écrans → [`standard-ui-ux.md`](standard-ui-ux.md), en proposition.
- Demande du porteur : « prenons d'abord les élèves » → [`eleve.md`](eleve.md) : 18 écrans, 2 surcouches, 114 captures, élève avec et sans activité.
- « Continuons sur les élèves » : parcours actifs (connexion, séance d'exercice, envoi, devoir à remplir, changement de classe, copie hors ligne) → `eleve.md` §4, 6 constats de plus (E18–E23), E10 corrigé (artefact de capture pleine page). Copies envoyées sur la base locale, remise à zéro ensuite.

## À trancher

- [ ] 2026-12-10 · audit-ui-ux-ecrans · Promouvoir `standard-ui-ux.md` en UDR opposable à tous les écrans (et l'ajouter à la grille de `test-ecrans`) ? — appliqué : laissé en proposition dans le chantier ; autres : UDR maintenant, ou section du guide `conventions.md` ; recommandé : UDR « standard UI/UX » dans la prochaine PR d'interface.
- [ ] 2026-12-10 · audit-ui-ux-ecrans · Enseignant ≥ `lg` : en-tête sur tous les écrans ou sur aucun (aujourd'hui accueil seulement, d'où le saut de 64 px) ? — appliqué : rien (aucun code) ; autres : en-tête partout ; aucun en-tête, avatar et aide dans la barre latérale ; recommandé : en-tête partout (même coque que direction et équipe).
- [ ] 2026-12-10 · audit-ui-ux-ecrans · Élève ≥ `lg` : garder la barre latérale sur « Ma classe », « Fiches », matière et leçon (amende UDR-0173 §3) ? — appliqué : rien ; autres : barre sur les seuls écrans ouverts depuis la barre ; statu quo ; recommandé : barre gardée dès `lg` sur tous les écrans sauf la séance.
- [ ] 2026-12-10 · audit-ui-ux-ecrans · Ouvrir le lot « panneau de lecture » (fenêtre superposée à URL partageable, ≥ `lg`), premier écran la fiche élève de l'enseignant ? — appliqué : rien ; autres : modale centrée sans URL (existant) ; ne rien faire ; recommandé : panneau à URL, `/feature panneau-de-lecture`.
- [ ] 2026-12-10 · audit-ui-ux-ecrans · Écran « Cours » de l'élève : un seul modèle à toutes les largeurs ? — appliqué : rien ; autres : puces sur toutes les largeurs ; liste sur toutes les largeurs ; recommandé : liste par matière partout, puces comme raccourcis.
- [ ] 2026-12-10 · audit-ui-ux-ecrans · Réglage du thème : à une seule place pour tous les rôles ? — appliqué : rien ; autres : en-tête pour tous ; menu du compte pour tous ; recommandé : menu du compte pour tous.
- [ ] 2026-12-10 · audit-ui-ux-ecrans · Refaire la mesure de navigation sur Staging (latence réelle d'Abidjan) avant le lot 2 ? — appliqué : mesure locale seulement ; recommandé : oui, dans le lot 2 (`/optimize`).
- [ ] 2026-12-10 · audit-ui-ux-ecrans · Élève sans activité : garder la carte « Ton premier exercice » ou la fenêtre (aujourd'hui les deux, avec deux exercices différents) ? — appliqué : rien (aucun code) ; autres : fenêtre seule ; les deux avec le même exercice ; recommandé : la carte seule (UDR-0199), lot É1.
- [ ] 2026-12-10 · audit-ui-ux-ecrans · Élève : un seul cadre (flèche + titre sur téléphone, barre latérale toujours là sur ordinateur, fond gris partout) ? — appliqué : rien ; autres : statu quo (3 cadres) ; recommandé : cadre unique, amendement d'UDR-0173 §3 et UDR-0132 §3.1.
- [ ] 2026-12-10 · audit-ui-ux-ecrans · « Feuille de papier » (devoir, exercice, résultat, fiche) en thème sombre : feuille sombre ou feuille claire assumée ? — appliqué : rien ; autres : feuille claire assumée et écrite dans une UDR ; recommandé : feuille sombre.
- [ ] 2026-12-10 · audit-ui-ux-ecrans · Menu « Plus » de l'élève : masquer les 4 entrées « Bientôt disponible » ? — appliqué : rien ; autres : un bloc « Bientôt » non cliquable ; statu quo ; recommandé : ne montrer que les entrées qui ouvrent un écran.

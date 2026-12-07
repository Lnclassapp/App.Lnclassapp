# Journal — ux-salle-de-revision

## 2026-12-07

- Demande du porteur : améliorer l'UI/UX de la Salle de révision, tester tous les écrans et les aligner sur les spécifications (UDR-0197, UDR-0173, skill `ecrans-wave`).
- Audit sur develop.lnclass.com avec le compte de l'agent (élève pilote) : 7 écrans, 390 et 1440 px, clair et sombre ; 2 bloquants, 4 majeurs, 1 mineur (voir `plan.md`).
- Écrans enseignant : l'enseignant de recette n'est pas pilote sur Develop ; vérifiés en local, base de dev avec classes pilotes.

- Lot U exécuté (constats 1 à 7 du plan). Écrans intérieurs pour tous (Salle de révision comprise, retour vers l'accueil du rôle), lignes plates, sections vides masquées, shell pour l'acteur connecté ; invité sans compte inchangé. Création d'une salle privée repliée dans un `<details>` (constat 7). « Ma classe » : valeurs lues dans le contrôleur `classroom` (séances à venir, annonces et messages visibles), sans nouvelle query.
- `test/architecture/layout_test.rb` échoue déjà sur `study_room_posts_controller.rb` (`find_or_create_by!` du signalement, hérité du lot C) : hors lot, non modifié.
- Messages de la Récré : affichés du plus récent au plus ancien (3 puis « Voir plus (n) »), au lieu de l'ordre chronologique.

## À trancher

- [ ] Accueil élève : le bouton cerclé « Salle de révision » devient-il une pastille « Révisions » comme chez l'enseignant ? L'accueil élève a déjà 8 pastilles (6 matières, Inviter, Plus) : une matière passerait dans « Plus ». Option prudente appliquée : accueil élève inchangé.

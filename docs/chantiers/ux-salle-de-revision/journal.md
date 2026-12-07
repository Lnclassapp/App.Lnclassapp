# Journal — ux-salle-de-revision

## 2026-12-07

- Demande du porteur : améliorer l'UI/UX de la Salle de révision, tester tous les écrans et les aligner sur les spécifications (UDR-0197, UDR-0173, skill `ecrans-wave`).
- Audit sur develop.lnclass.com avec le compte de l'agent (élève pilote) : 7 écrans, 390 et 1440 px, clair et sombre ; 2 bloquants, 4 majeurs, 1 mineur (voir `plan.md`).
- Écrans enseignant : l'enseignant de recette n'est pas pilote sur Develop ; vérifiés en local, base de dev avec classes pilotes.

- Lot U exécuté (constats 1 à 7 du plan). Écrans intérieurs pour tous (Salle de révision comprise, retour vers l'accueil du rôle), lignes plates, sections vides masquées, shell pour l'acteur connecté ; invité sans compte inchangé. Création d'une salle privée repliée dans un `<details>` (constat 7). « Ma classe » : valeurs lues dans le contrôleur `classroom` (séances à venir, annonces et messages visibles), sans nouvelle query.
- `test/architecture/layout_test.rb` échoue déjà sur `study_room_posts_controller.rb` (`find_or_create_by!` du signalement, hérité du lot C) : hors lot, non modifié.
- Messages de la Récré : affichés du plus récent au plus ancien (3 puis « Voir plus (n) »), au lieu de l'ordre chronologique.

- Le porteur valide la maquette `maquettes/salle-onglets.html` : liste des salles, onglets « Messages » et « Salle », bouton flottant, fenêtre centrale sur ordinateur. Il ajoute : « nous devons pouvoir ajouter les exercices des leçons à la salle » (lot X).
- Décisions du porteur : « Salle de révision » devient « Révisions » pour tous les utilisateurs ; sur l'accueil élève, la pastille « Révisions » remplace « Inviter ». (Cela remplace sa décision antérieure de garder « Salle de révision » dans le menu de gauche.)
- Ouverture aux salles privées : ajouter des exercices de leçon n'est plus limité à « Ma classe » (demande du porteur, « à la salle »).

- Correction du porteur (2026-12-07) : le menu de gauche garde « Salle de révision » ; « Révisions » vaut pour les titres, les pastilles élève et enseignant et la liste des salles (clé `study_room_bubble`).
- Lot V exécuté : « Révisions » (titres, pastille enseignant : la clé `study_room_short` disparaît) ; accueil élève : la pastille « Révisions » remplace « Inviter » chez l'élève pilote et le bouton cerclé disparaît, hors pilote rien ne change ; liste des salles à la WhatsApp (dernier message visible ou prochaine séance, heure à droite, lecture groupée par `Queries::Classroom::StudyRoomPreviewsQuery`, deux requêtes par nature de salle) ; salle à deux onglets « Messages » (bulles, annonces épinglées, champ fixé en bas) et « Salle » (séance en cours, À venir avec « Participer » / « Inscrit », Terminées, « Programmer » flottant). Aucune route, migration, policy ni use case.
- Le bouton flottant « + » de la liste ouvre le formulaire de nom dans la fenêtre `ui_modal` existante (POST sur `private_study_rooms_path`) : aucune route nouvelle.
- Les lignes de la liste mènent directement à l'onglet Salle. L'écran `classroom_study_room_path` (Ma classe) n'a plus de porte et l'écran de la salle privée ne sert plus qu'aux membres et invitations (porte : « N membres » de l'en-tête) ; à retirer ou à fondre dans un lot suivant.
- Une discussion en bulles se lit en entier, du plus ancien au plus récent : les messages ne sont plus repliés derrière « Voir plus » (les annonces et les séances le restent). Les actions Répondre, Signaler, Supprimer et Suspendre sont sous la bulle, découvertes par un toucher sur elle (`<details>`).
- Tests adaptés, sans affaiblissement : libellés « Révisions » ; « Récré » devient « Messages » ; les séances à venir se replient dans `#study_room_upcoming` ; la ligne d'une salle privée mène à `seances`.
- Lot X exécuté : « Programmer une séance » propose « Depuis une leçon » (cours, puis fiche Prépare interro ou devoirs, puis exercices, par paramètres de l'écran `nouvelle`) ; « Ajouter aux Révisions » depuis une fiche liste « Ma classe » et les salles privées de l'élève. Aucune route, migration, policy ni use case. Pour une salle privée, le niveau et la série des leçons viennent des classes pilotes de l'élève (une salle privée n'a pas de niveau) ; sans classe pilote, pas de choix. Le contrôleur de programmation n'exige plus « Ma classe » pour une source de leçon : l'accès à la salle (membre) reste vérifié en amont, l'invité sans compte reste refusé.
- Lot W exécuté : sur ordinateur (lg et plus), une ligne de la liste « Révisions » ouvre la salle dans une fenêtre centrale (`<dialog>` du contrôleur `modal` + Turbo Frame `study_room_window`, `data-turbo-action="advance"`) ; l'adresse change, Échap, la croix, le fond et le retour du navigateur ferment, une adresse ouverte directement donne l'écran complet, téléphone inchangé. Layout `study_room_window` servi aux requêtes de ce frame (séances, messages, programmer, séance, membres et invitations de la salle privée) ; aucune route, migration, policy ni use case.
- La fenêtre reste dans les écrans de la salle : un lien qui en sort (flèche retour vers la liste) ferme la fenêtre, tout autre lien prend l'écran entier. Rejoindre avec un code et l'invité sans compte gardent l'écran complet.
- Limite connue : un retour du navigateur entre deux écrans de la fenêtre (ex. Programmer vers Salle) restaure l'écran complet de la salle, pas la fenêtre. Option prudente retenue (voir « À trancher »).

## À trancher

- [x] Accueil élève : pastille « Révisions » à la place d'« Inviter ». Tranché par le porteur le 2026-12-07 (lot V).
- [ ] « Cacher toutes les autres pastilles dans Plus jusqu'à leur activation par l'équipe dans l'onglet pilote » : le périmètre n'est pas précisé (Révisions seulement, fonctions en test ou matières). Option prudente appliquée : sans pilote, la pastille « Révisions » est absente et l'accueil reste inchangé. Tout autre masquage demande un réglage par fonction dans l'écran pilote (données), donc un cadrage à part.
- [ ] Compteur de non-lus sur la liste des salles (maquette, cadre 1) : il faut enregistrer ce que chacun a lu, donc une nouvelle table (migration), ce qui dépasse une retouche. Option prudente appliquée : la ligne montre le dernier message et l'heure, sans compteur.
- [ ] Accueil enseignant : la pastille « Inviter » reste à côté de « Révisions ». La consigne « remplace Inviter » ne vise que l'accueil élève.
- [ ] Salle privée et niveau : les leçons proposées dans une salle privée sont celles du niveau des classes pilotes de l'élève, pas celles d'un autre niveau choisi par le créateur. Option prudente appliquée. Une autre règle (niveau propre à la salle) demanderait une colonne, donc une migration.
- [ ] Libellé du bouton de la fiche : il reste « Ajouter aux Révisions » (nom retenu au lot V) et non « Ajouter à une salle ».
- [ ] Retour du navigateur entre deux écrans de la fenêtre centrale : il rouvre l'écran complet de la salle (restauration Turbo), pas la fenêtre. Option prudente appliquée ; la fenêtre sur l'historique demande un contrôleur de navigation à part (lot ultérieur, réversible).

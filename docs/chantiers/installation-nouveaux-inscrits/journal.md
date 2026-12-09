# Journal — Installation proposée aux nouveaux inscrits

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-12-09 | L'installation est proposée sur l'accueil de chaque rôle dès l'inscription | Décision du porteur : les nouveaux inscrits ne la voyaient jamais | UDR-XXXX-installation-proposee-a-tous |
| 2026-12-09 | Une fenêtre déjà ouverte (ou en chargement) sur l'accueil fait passer l'installation à la visite suivante | Règle « jamais deux fenêtres » (UDR-0179 §3.2) conservée, sans enchaîner deux fenêtres | idem |

## À trancher

- [ ] 2026-12-09 · installation-nouveaux-inscrits · Sur l'accueil élève, quand la fenêtre « Ton premier exercice » s'est ouverte, la pop-up d'installation s'ouvre-t-elle juste après sa fermeture par « Plus tard » ? — appliqué : non, elle attend la visite suivante de l'accueil ; autres : l'enchaîner tout de suite ; recommandé : attendre (réversible : le contrôleur install)

## Ce qu'on a appris sur la codebase

**Rapport de cause.**

1. Chaîne : `Classroom::StudentHomesController#show` rend `classroom/student_homes/show.html.erb` ; sa dernière ligne rend `shared/navigation/_install_banner` `unless first_exercise_prompt?`. `FirstExercisePrompt#first_exercise_prompt?` est vrai pour tout élève dont la session ne porte pas `:first_exercise_done` ; ce drapeau n'est posé que par `Classroom::StudentFirstExercisesController#show`, et seulement si une copie est rendue. Côté enseignant, `teacher_homes/show.html.erb:67` rend la pop-up seulement si `TeacherGettingStarted.install_invite?` (classe active et liste de démarrage disparue). Côté direction, aucun écran ne rend la pop-up.
2. Cause : `app/views/classroom/student_homes/show.html.erb:62` décide côté serveur, sur un drapeau de session qui n'existe pas encore pour un nouvel élève (ni pour un élève sans exercice, ni après une reconnexion), au lieu de laisser le navigateur ouvrir la pop-up quand aucune autre fenêtre n'est ouverte ; `app/domain/entities/classroom/teacher_getting_started.rb:30` réserve l'invite aux enseignants déjà actifs ; `school_admin/classrooms/index.html.erb` ne la rend pas.
3. Trou de test : `test/system/identity/install_banner_test.rb` ne connecte qu'un élève qui a déjà rendu une copie et un enseignant actif (`active_teacher`) ; aucun test ne connecte un compte neuf.

Reformulation sans les mots du symptôme : l'accueil exclut d'office les comptes qui n'ont encore rien fait, alors que la seule contrainte était de ne pas superposer deux fenêtres.

## Dette laissée derrière

| Quoi | Pourquoi reporté | Chantier de suivi |
|---|---|---|
| — | | |

# UDR-0202 : L'installation proposée dès l'inscription, sur l'accueil de chaque rôle
<!-- index
titre: Installation proposée dès l'inscription, à chaque rôle
statut: Accepté
adr-lie: [0082](../adr/0082-application-installable-sans-page-de-compte-sur-le-telephone.md)
problematique: Les nouveaux inscrits ne se voyaient jamais proposer l'installation de l'application.
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-09 |
| **Chantier** | `docs/chantiers/installation-nouveaux-inscrits` |
| **ADR lié** | ADR-0082 |
| **Amende** | UDR-0078 (amendement du 2026-10-07 : accueil élève et enseignant) · UDR-0179 §3.2 (« l'invitation à installer attend » la première copie) · UDR-0200 §3.3 (l'invite « Installer » après la première classe active) |
| **Remplacé par** | — |

---

## 1. Contexte

Plusieurs élèves signalent qu'ils ne voient pas l'option d'installer Lnclass à leur inscription. L'élève ne la voyait qu'après une copie rendue, et seulement si l'accueil l'avait constaté pendant la même session ; l'enseignant seulement après une classe active ; la direction jamais. Le moment où l'utilisateur est le plus disposé à installer, l'inscription, était exclu.

## 2. Décision

Décision du porteur (2026-12-09) : la pop-up d'installation (feuille de UDR-0078) est rendue sur l'accueil de chaque rôle, dès la première visite, quel que soit l'avancement. La seule contrainte gardée est « jamais deux fenêtres ouvertes à la fois » : elle est tenue dans le navigateur, au moment d'ouvrir, et non plus par une condition du serveur. Si une autre fenêtre est ouverte, la pop-up s'ouvre juste après sa fermeture (décision du porteur, 2026-12-09).

## 3. Règles d'implémentation

**Où**
- Élève : `classroom/student_homes/show.html.erb`, sans condition (`role: "student"`).
- Enseignant : `classroom/teacher_homes/show.html.erb`, sans condition (`role: "teacher"`) ; `TeacherGettingStarted.install_invite?` disparaît avec ses tests.
- Direction : `school_admin/classrooms/index.html.erb` (premier onglet de sa barre), en dernier, `role: "school_admin"` ; textes `shared.navigation.install_banner.*.school_admin` sur le modèle de ceux de l'enseignant (« vos classes, vos enseignants »).

**Comportement (`install_controller.js`)**
- Inchangé : téléphone seulement, rien dans l'app installée ni dans la coque Android, 3 jours de silence après « Plus tard ».
- Avant d'ouvrir, le contrôleur regarde la page : si le cadre `student_first_exercise_prompt` est présent et n'a pas fini de se charger, il attend son chargement ; si une autre `dialog` est ouverte (la fenêtre « Ton premier exercice », par exemple), il attend sa fermeture (« Plus tard », croix, Échap ou fond), puis ouvre la pop-up d'installation dans la même visite, avec les mêmes conditions (téléphone, hors app installée, hors 3 jours de silence). Si l'élève quitte la page (« Commencer »), rien ne s'ouvre. Cadre vide ou absent, aucune autre fenêtre : la pop-up s'ouvre tout de suite.
- Jamais deux fenêtres ouvertes en même temps ; la seconde s'ouvre juste après la fermeture de la première.

**États obligatoires**
- Compte neuf sans rien : pop-up ouverte.
- Élève avec « Ton premier exercice » : la fenêtre de l'exercice seule ; juste après « Plus tard » (ou la croix, Échap, le fond), la pop-up d'installation s'ouvre ; après « Commencer », rien.
- App installée : rien.

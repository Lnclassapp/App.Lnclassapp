// Les plafonds du premier chargement, en Ko de JavaScript (gzip). Un plafond ne monte pas sans raison écrite ici.

/** Un écran public simple. Le socle (React, routeur, liste des adresses) en prend déjà 117. */
export const PUBLIC_BUDGET = 130
/** Un écran connecté simple : le même, plus le cadre (menus, compte, aide, état hors connexion). */
export const CONNECTED_BUDGET = PUBLIC_BUDGET + 24

type Exception = { reason: string; caps: Record<string, number> }

/** Les écrans vraiment riches, chacun avec son plafond. */
export const EXCEPTIONS: Exception[] = [
  {
    reason: "clavier du code secret, compte reconnu et aide, visibles dès l'ouverture",
    caps: { "/login/": 137, "/teacher/": 137, "/student/": 137 },
  },
  {
    reason: "inscription en une page : école, classe, identité et code secret s'enchaînent sans rien recharger",
    caps: { "/student-signup/": 146, "/c/$code/": 156 },
  },
  {
    reason: "fiche publique : questions corrigées sur place et figures",
    caps: { "/$short_path/": 137, "/r/$short_path/": 137, "/r/$short_path/imprimer/": 135 },
  },
  {
    reason: "feuille d'exercice : tous les types de question, énoncé en blocs, figures, copie gardée hors connexion",
    caps: {
      "/exercises/$public_id/": 160,
      "/exercises/$public_id/offline_copy/": 165,
      "/sessions/$public_id/": 158,
      "/sessions/$public_id/result/": 161,
      "/courses/$course_slug/fiche/": 161,
      "/courses/$course_slug/feuilles/$sheet/": 165,
      "/courses/$course_slug/feuilles/$sheet/remplir/": 167,
      "/students/classroom/devoirs/$sheet/": 164,
      "/students/classroom/devoirs/$sheet/remplir/": 168,
      "/classrooms/$classroom_public_id/courses/$course_slug/feuilles/$sheet/": 163,
    },
  },
  {
    reason: "accueil et leçons de l'élève : copies en attente, recherche, cartes des leçons",
    caps: { "/students/": 158, "/students/classroom/": 157, "/courses/": 159 },
  },
  {
    reason: "page d'une classe ou d'une école : code QR à montrer, suivi et fenêtres de gestion",
    caps: {
      "/classrooms/$public_id/": 163,
      "/classrooms/$classroom_public_id/courses/$course_slug/": 165,
      "/school-admin/classrooms/$public_id/": 171,
      "/teams/schools/": 156,
      "/teams/schools/$public_id/": 165,
      "/teams/schools/$school_public_id/follow-up/": 160,
    },
  },
  {
    reason: "suivi d'un devoir : élèves, progrès, remédiation et questions les moins réussies sur le même écran",
    caps: { "/classrooms/$classroom_public_id/assignments/$public_id/": 155 },
  },
  {
    reason: "éditeur d'articles",
    caps: { "/teams/blog/": 160, "/teams/blog/new/": 157, "/teams/blog/$public_id/edit/": 157 },
  },
  {
    reason: "import de leçons : aperçu du contenu et de ses erreurs",
    caps: { "/teams/imports/new/": 160, "/teams/imports/$public_id/": 160 },
  },
  { reason: "galerie des composants, pour l'équipe", caps: { "/design/": 166, "/design/plus": 160 } },
]

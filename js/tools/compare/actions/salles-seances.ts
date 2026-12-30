import type { Action } from "../lib/compare.ts"

const TLE_D = "/salle-de-revision/classe/CTeD1111111111"
const C3E1 = "/salle-de-revision/classe/C3e11111111111"
const PRIVATE = "/salle-de-revision/privees/SaLLeBac111111"
const GUEST = "/salle-de-revision/invite/SaLLeBac111111"

const plan = { role: "teacher", method: "POST", path: `${C3E1}/seances` } as const
const planTle = { ...plan, role: "student_tle", path: `${TLE_D}/seances` } as const
const planPrivate = { ...plan, role: "student_tle", path: `${PRIVATE}/seances` } as const
const base = { title: "Révision du soir", instructions: "Un cahier.", starts_at: "2026-12-18T16:00", ends_at: "2026-12-18T17:00" }
const question = (index: number, type: string, prompt: string, details = "") => ({
  [`questions[${index}][type]`]: type,
  [`questions[${index}][prompt]`]: prompt,
  [`questions[${index}][details]`]: details,
})
const written = question(0, "written", "Explique la mitose.", "Cinq lignes.")
const lesson = { ...base, course_slug: "la-cellule", sheet: "notion-la-cellule-la-membrane-plasmique" }

const join = { role: "student_tle", method: "POST", form: {} } as const
const remove = { role: "teacher", method: "DELETE", form: {} } as const
const write = { role: "teacher", method: "POST", path: `${C3E1}/recre` } as const
const writeTle = { ...write, path: `${TLE_D}/recre` } as const
const message = (body: string) => ({ post_kind: "message", body })
const announcement = { post_kind: "announcement", body: "Composition vendredi." }
const report = { role: "student_tle", method: "POST", form: {} } as const
const mute = { role: "teacher", method: "PATCH", form: {} } as const
const hide = { role: "teacher", method: "DELETE", form: {} } as const
const judge = { role: "team_admin", method: "PATCH", path: "/teams/study-room-reports/PostQuestion11" } as const

export default [
  { ...plan, name: "séance à questions libres", form: { ...base, ...written, ...question(1, "true_false", "L'ADN est dans le noyau.") } },
  { ...plan, name: "un élève programme", role: "student", form: { ...base, ...written } },
  { ...plan, name: "sans titre", form: { ...base, ...written, title: " " } },
  { ...plan, name: "titre trop long", form: { ...base, ...written, title: "x".repeat(161) } },
  { ...plan, name: "consignes trop longues", form: { ...base, ...written, instructions: "x".repeat(2001) } },
  { ...plan, name: "sans question", form: base },
  { ...plan, name: "question sans énoncé", form: { ...base, ...question(0, "written", " ") } },
  { ...plan, name: "question d'un type inconnu", form: { ...base, ...question(0, "essay", "Explique.") } },
  {
    ...plan,
    name: "cinq questions",
    form: { ...base, ...Object.assign({}, ...[0, 1, 2, 3, 4].map((at) => question(at, "written", `Q${at}`))) },
  },
  {
    ...plan,
    name: "six questions",
    form: { ...base, ...Object.assign({}, ...[0, 1, 2, 3, 4, 5].map((at) => question(at, "written", `Q${at}`))) },
  },
  { ...plan, name: "fin avant début", form: { ...base, ...written, ends_at: "2026-12-18T15:00" } },
  { ...plan, name: "séance trop longue", form: { ...base, ...written, ends_at: "2026-12-19T16:00" } },
  { ...plan, name: "début passé", form: { ...base, ...written, starts_at: "2026-12-16T10:00", ends_at: "2026-12-16T11:00" } },
  { ...plan, name: "date impossible", form: { ...base, ...written, starts_at: "2026-02-30T10:00" } },
  { ...plan, name: "date mal formée", form: { ...base, ...written, starts_at: "18/12/2026 16:00" } },
  { ...plan, name: "leçon d'un autre niveau", form: lesson },
  { ...plan, name: "leçon inconnue", form: { ...lesson, course_slug: "inconnue" } },
  { ...planTle, name: "séance depuis une fiche", form: lesson },
  { ...planTle, name: "séance depuis un exercice", form: { ...lesson, sheet: "toute-la-lecon", exercise_public_id: "CeX2z111111111" } },
  { ...planTle, name: "exercice hors de la fiche", form: { ...lesson, exercise_public_id: "ThaX1z11111111" } },
  { ...planTle, name: "fiche inconnue", form: { ...lesson, sheet: "inconnue" } },
  { ...planTle, name: "leçon sans fiche", form: { ...base, course_slug: "la-cellule" } },
  { ...planTle, name: "fiche et questions libres", form: { ...lesson, ...written } },
  { ...planTle, name: "fiche hors des matières de l'enseignant", role: "teacher", form: lesson },
  { ...planTle, name: "fiche par une enseignante", role: "teacher_no_days", form: lesson },
  { ...planTle, name: "fiche sans titre", form: { ...lesson, title: "" } },
  { ...planPrivate, name: "séance d'une salle privée", form: { ...base, ...written } },
  { ...planPrivate, name: "fiche dans une salle privée", form: lesson },
  { ...planPrivate, name: "l'invité programme", role: "guest", path: `${GUEST}/seances`, form: { ...base, ...written } },
  { ...planPrivate, name: "l'invité ne prend pas une leçon", role: "guest", path: `${GUEST}/seances`, form: lesson },

  { ...join, name: "participer avant l'heure", path: `${TLE_D}/seances/SeanceVenir111/participation` },
  { ...join, name: "participer de nouveau", path: `${TLE_D}/seances/SeanceCours111/participation` },
  { ...join, name: "participer après la fin", path: `${TLE_D}/seances/SeanceFinie111/participation` },
  { ...join, name: "un enseignant ne participe pas", role: "teacher", path: `${TLE_D}/seances/SeanceVenir111/participation` },
  { ...remove, name: "retirer un participant", path: `${TLE_D}/seances/SeanceVenir111/participants/ELeve711111111` },
  { ...remove, name: "retirer pendant la séance", path: `${TLE_D}/seances/SeanceCours111/participants/Aminata1111111` },
  { ...remove, name: "participant inconnu", path: `${TLE_D}/seances/SeanceVenir111/participants/Awa11111111111` },
  { ...remove, name: "l'invité retire un participant", role: "guest", path: `${GUEST}/seances/SeancePrivee11/participants/Aminata1111111` },
  {
    ...remove,
    name: "un élève ne retire personne",
    role: "student_tle",
    path: `${TLE_D}/seances/SeanceVenir111/participants/ELeve711111111`,
  },

  { ...write, name: "écrire un message", form: message("  Bonjour à tous.  ") },
  { ...write, name: "un élève écrit", role: "student", form: message("Qui révise ce soir ?") },
  { ...write, name: "message de 2000 caractères", form: message("x".repeat(2000)) },
  { ...write, name: "message trop long", form: message("x".repeat(2001)) },
  { ...write, name: "message vide", form: message("  ") },
  { ...write, name: "sorte inconnue", form: { post_kind: "poll", body: "Oui ?" } },
  { ...write, name: "faire une annonce", form: announcement },
  { ...write, name: "un élève n'annonce pas", role: "student", form: announcement },
  { ...write, name: "répondre à un message d'une autre salle", form: { ...message("Oui."), reply_to: "PostQuestion11" } },
  { ...write, name: "parler d'une séance d'une autre salle", form: { ...message("Oui."), subject: "SeanceVenir111" } },
  { ...write, name: "deux sujets à la fois", form: { ...message("Oui."), reply_to: "PostQuestion11", subject: "SeanceVenir111" } },
  { ...writeTle, name: "message pendant une séance", form: message("Bonjour.") },
  { ...writeTle, name: "annonce pendant une séance", form: announcement },
  { ...writeTle, name: "annonce qui répond", form: { ...announcement, reply_to: "PostQuestion11" } },
  { ...writeTle, name: "annonce sur une séance", form: { ...announcement, subject: "SeanceVenir111" } },
  { ...write, name: "l'invité écrit pendant sa séance", role: "guest", path: `${GUEST}/recre`, form: message("Bonjour.") },
  { ...write, name: "pas d'annonce dans une salle privée", role: "student_tle", path: `${PRIVATE}/recre`, form: announcement },

  { ...report, name: "signaler un message", path: `${TLE_D}/recre/PostReponse111/signalement` },
  { ...report, name: "signaler le sien", path: `${TLE_D}/recre/PostQuestion11/signalement` },
  { ...report, name: "signaler un message retiré", path: `${TLE_D}/recre/PostCache11111/signalement` },
  { ...report, name: "signaler dans une salle privée", path: `${PRIVATE}/recre/Postinvite1111/signalement` },
  { ...report, name: "l'invité ne signale pas", role: "guest", path: `${GUEST}/recre/PostSaLLe11111/signalement` },
  { ...mute, name: "suspendre un élève", path: `${TLE_D}/recre/PostQuestion11/suspension` },
  { ...mute, name: "ne pas suspendre un enseignant", path: `${TLE_D}/recre/PostReponse111/suspension` },
  { ...mute, name: "un élève ne suspend pas", role: "student_tle", path: `${TLE_D}/recre/PostReponse111/suspension` },
  { ...hide, name: "retirer un message", path: `${TLE_D}/recre/PostQuestion11` },
  { ...hide, name: "retirer un message déjà retiré", path: `${TLE_D}/recre/PostCache11111` },
  { ...hide, name: "un élève ne retire pas", role: "student_tle", path: `${TLE_D}/recre/PostReponse111` },
  { ...hide, name: "la propriétaire retire dans sa salle", role: "student_tle", path: `${PRIVATE}/recre/Postinvite1111` },
  { ...hide, name: "l'invité ne retire pas", role: "guest", path: `${GUEST}/recre/PostSaLLe11111` },

  { ...judge, name: "retirer le message signalé", form: { operation: "hide" } },
  { ...judge, name: "écarter le signalement", form: { operation: "dismiss" } },
  { ...judge, name: "décision inconnue", form: { operation: "ban" } },
  { ...judge, name: "sans signalement en attente", path: "/teams/study-room-reports/PostCache11111", form: { operation: "hide" } },
  { ...judge, name: "message inconnu", path: "/teams/study-room-reports/inconnu", form: { operation: "hide" } },
  { ...judge, name: "le terrain décide", role: "team_field", form: { operation: "dismiss" } },

  { ...plan, name: "titre de 160 caractères accentués", form: { ...base, ...written, title: "é".repeat(160) } },
  { ...plan, name: "titre à espaces multiples", form: { ...base, ...written, title: "  Révision   du \t soir " } },
  { ...plan, name: "séance sans aucun champ", form: {} },
  { ...plan, name: "titre en liste", form: { "title[]": ["Révision"], starts_at: base.starts_at, ends_at: base.ends_at, ...written } },
  { ...plan, name: "durée de trois heures", form: { ...base, ...written, ends_at: "2026-12-18T19:00" } },
  { ...plan, name: "durée de trois heures et une minute", form: { ...base, ...written, ends_at: "2026-12-18T19:01" } },
  { ...plan, name: "début égal à la fin", form: { ...base, ...written, ends_at: base.starts_at } },
  { ...plan, name: "début à l'instant", form: { ...base, ...written, starts_at: "2026-12-16T10:30", ends_at: "2026-12-16T11:00" } },
  { ...plan, name: "date avec secondes", form: { ...base, ...written, starts_at: "2026-12-18T16:00:30" } },
  { ...plan, name: "date avec fuseau", form: { ...base, ...written, starts_at: "2026-12-18T16:00+05:00" } },
  { ...plan, name: "date sans heure", form: { ...base, ...written, starts_at: "2026-12-18" } },
  { ...plan, name: "début vide", form: { ...base, ...written, starts_at: "" } },
  { ...plan, name: "séance dans plus d'un an", form: { ...base, ...written, starts_at: "2028-12-18T16:00", ends_at: "2028-12-18T17:00" } },
  { ...plan, name: "énoncé trop long", form: { ...base, ...question(0, "written", "x".repeat(2001)) } },
  { ...plan, name: "précisions trop longues", form: { ...base, ...question(0, "written", "Explique.", "x".repeat(2001)) } },
  {
    ...plan,
    name: "question vide entre deux",
    form: { ...base, ...written, ...question(1, "written", ""), ...question(2, "true_false", "Vrai ?") },
  },
  { ...plan, name: "question sans précisions", form: { ...base, "questions[0][type]": "written", "questions[0][prompt]": "Explique." } },
  { ...plan, name: "la direction programme", role: "school_head", form: { ...base, ...written } },
  { ...planTle, name: "exercice inconnu", form: { ...lesson, exercise_public_id: "inconnu" } },
  { ...planTle, name: "exercice sans fiche", form: { ...base, course_slug: "la-cellule", exercise_public_id: "CeX2z111111111" } },
  { ...planTle, name: "fiche sans leçon", form: { ...base, ...written, sheet: "toute-la-lecon" } },

  { ...join, name: "l'invité participe", role: "guest", path: `${GUEST}/seances/SeancePrivee11/participation` },
  { ...join, name: "séance d'une autre salle", path: `${PRIVATE}/seances/SeanceVenir111/participation` },
  { ...join, name: "élève d'une autre classe", role: "student", path: `${TLE_D}/seances/SeanceVenir111/participation` },
  { ...remove, name: "retirer après la fin", path: `${TLE_D}/seances/SeanceFinie111/participants/Aminata1111111` },
  {
    ...remove,
    name: "la propriétaire retire dans sa salle",
    role: "student_tle",
    path: `${PRIVATE}/seances/SeancePrivee11/participants/Aminata1111111`,
  },

  { ...write, name: "message sans aucun champ", form: {} },
  { ...write, name: "message en liste", form: { post_kind: "message", "body[]": ["Bonjour."] } },
  { ...write, name: "message de plusieurs lignes", form: message(" Un\r\n\r\n  deux  ") },
  { ...write, name: "annonce de 2001 caractères", form: { ...announcement, body: "x".repeat(2001) } },
  { ...write, name: "répondre à un message inconnu", form: { ...message("Oui."), reply_to: "inconnu" } },
  { ...write, name: "réponse et sujet vides", form: { ...message("Oui."), reply_to: "", subject: "" } },
  { ...write, name: "élève d'une autre classe", role: "student_tle", form: message("Bonjour.") },
  { ...write, name: "la direction écrit", role: "school_head", form: message("Bonjour.") },
  { ...write, name: "l'invité annonce", role: "guest", path: `${GUEST}/recre`, form: announcement },
  { ...report, name: "l'enseignant signale", role: "teacher", path: `${TLE_D}/recre/PostQuestion11/signalement` },
  { ...report, name: "signaler depuis une autre salle", path: `${PRIVATE}/recre/PostReponse111/signalement` },
  { ...mute, name: "suspendre dans une salle privée", path: `${PRIVATE}/recre/PostSaLLe11111/suspension` },
  { ...mute, name: "suspendre depuis un message retiré", path: `${TLE_D}/recre/PostCache11111/suspension` },
  { ...hide, name: "retirer depuis une autre classe", path: `${C3E1}/recre/PostQuestion11` },
  { ...judge, name: "sans décision", form: {} },
  { ...judge, name: "la direction décide", role: "school_head", form: { operation: "hide" } },
] satisfies readonly Action[]

import type { Action } from "../lib/compare.ts"

const C3E1 = "/classrooms/C3e11111111111"
const TLE_D = "/classrooms/CTeD1111111111"
const assign = { role: "teacher", method: "POST", path: `${C3E1}/assignments` } as const
const firstDays = { ...assign, role: "teacher_no_days", path: `${TLE_D}/assignments` } as const
const batch = { role: "teacher", method: "POST", path: `${C3E1}/assignment_batches` } as const
const firstBatch = { ...batch, role: "teacher_no_days", path: `${TLE_D}/assignment_batches` } as const
const archive = { role: "teacher", method: "PATCH", path: "/assignments/DevCours111111/archive" } as const
const days = { role: "teacher", method: "PATCH", path: `${C3E1}/session_days` } as const
const remind = { role: "teacher", method: "POST" } as const
const exercise = (key: string) => ({ "assignment[assignable_type]": "Exercise", "assignment[assignable_key]": key })
/** La carte : Rails met « card » à côté d'« assignment », l'API Node au même niveau. */
const card = (key: string, weekdays?: readonly string[]) => ({
  form: { ...exercise(key), ...(weekdays && { "assignment[weekdays][]": weekdays }), card: "1" },
  json: { assignable_type: "Exercise", assignable_key: key, ...(weekdays && { weekdays }), card: "1" },
})
const inClass = { classroom_public_id: "C3e11111111111" }
export default [
  { ...assign, name: "assigner un exercice", form: exercise("PoidsX5z111111") },
  { ...assign, name: "assigner depuis une carte", ...card("PoidsX5z111111") },
  { ...assign, name: "déjà assigné", form: exercise("ThaX8z11111111") },
  { ...assign, name: "déjà assigné, depuis une carte", ...card("ThaX8z11111111") },
  { ...assign, name: "réassigner après un retrait", form: exercise("ThaX2z11111111") },
  { ...assign, name: "exercice en brouillon", form: exercise("BrouX1z1111111") },
  { ...assign, name: "exercice d'un autre niveau", form: exercise("BaryX1z1111111") },
  { ...assign, name: "exercice inconnu", form: exercise("inconnu") },
  { ...assign, name: "sorte inconnue", form: { "assignment[assignable_type]": "Course", "assignment[assignable_key]": "thales" } },
  { ...assign, name: "sans rien", form: {} },
  { ...assign, name: "classe archivée", path: "/classrooms/C3e9Arch111111/assignments", form: exercise("PoidsX5z111111") },
  { ...assign, name: "l'équipe assigne sans échéance", role: "team_content", form: exercise("PoidsX5z111111") },
  {
    ...assign,
    name: "l'équipe envoie des jours",
    role: "team_admin",
    form: { ...exercise("PoidsX5z111111"), "assignment[weekdays][]": ["", "1"] },
  },
  { ...firstDays, name: "sans jours de cours", form: exercise("CeX1z111111111") },
  { ...firstDays, name: "aucun jour coché", form: { ...exercise("CeX1z111111111"), "assignment[weekdays][]": [""] } },
  { ...firstDays, name: "jour impossible", form: { ...exercise("CeX1z111111111"), "assignment[weekdays][]": ["", "9"] } },
  { ...firstDays, name: "assigner et donner ses jours", form: { ...exercise("CeX2z111111111"), "assignment[weekdays][]": ["", "1", "4"] } },
  {
    ...firstDays,
    name: "donner ses jours depuis une carte",
    ...card("CeX2z111111111", ["", "2"]),
  },

  { ...archive, name: "retirer un devoir", form: inClass },
  { ...archive, name: "retirer le devoir d'un envoi", path: "/assignments/DevLot21111111/archive", form: { ...inClass, batch_sheet: "1" } },
  { ...archive, name: "devoir déjà retiré", path: "/assignments/DevArch1111111/archive", form: inClass },
  { ...archive, name: "devoir d'une autre de mes classes", path: "/assignments/DevTrois211111/archive", form: inClass },
  { ...archive, name: "devoir sans classe", form: {} },
  { ...archive, name: "devoir d'une classe qui n'est pas la mienne", role: "teacher_no_days", form: inClass },

  { ...batch, name: "envoyer plusieurs exercices", form: { "exercise_public_ids[]": ["PoidsX5z111111", "PoidsX6z111111"] } },
  { ...batch, name: "envoi en partie déjà assigné", form: { "exercise_public_ids[]": ["ThaX8z11111111", "PoidsX6z111111"] } },
  { ...batch, name: "envoi tout déjà assigné", form: { "exercise_public_ids[]": ["ThaX7z11111111", "ThaX8z11111111"] } },
  { ...batch, name: "envoi sans exercice", form: {} },
  { ...batch, name: "envoi d'un seul identifiant, pas une liste", form: { exercise_public_ids: "PoidsX5z111111" } },
  {
    ...batch,
    name: "envoi de plus de dix exercices",
    form: { "exercise_public_ids[]": [...Array(11).keys()].map((index) => `ThaX${index + 1}z11111111`) },
  },
  { ...batch, name: "envoi avec un brouillon", form: { "exercise_public_ids[]": ["PoidsX5z111111", "BrouX1z1111111"] } },
  { ...batch, name: "envoi d'un autre niveau", form: { "exercise_public_ids[]": ["BaryX1z1111111"] } },
  {
    ...batch,
    name: "envoi à l'échéance annoncée",
    form: { "exercise_public_ids[]": ["PoidsX5z111111"], "weekdays[]": ["1", "5"], expected_due_on: "2026-12-18" },
  },
  {
    ...batch,
    name: "envoi dont l'échéance a changé",
    form: { "exercise_public_ids[]": ["PoidsX5z111111"], "weekdays[]": ["1", "5"], expected_due_on: "2026-12-17" },
  },
  {
    ...batch,
    name: "envoi à une classe archivée",
    path: "/classrooms/C3e9Arch111111/assignment_batches",
    form: { "exercise_public_ids[]": ["PoidsX5z111111"] },
  },
  { ...firstBatch, name: "envoi sans jours de cours", form: { "exercise_public_ids[]": ["CeX1z111111111", "CeX2z111111111"] } },
  {
    ...firstBatch,
    name: "envoi qui donne les jours",
    form: { "exercise_public_ids[]": ["CeX1z111111111", "CeX2z111111111"], "weekdays[]": ["2", "4"] },
  },
  { ...firstBatch, name: "envoi avec un jour impossible", form: { "exercise_public_ids[]": ["CeX1z111111111"], "weekdays[]": ["9"] } },

  { ...days, name: "changer ses jours", form: { "session_days[weekdays][]": ["", "2", "4"] } },
  { ...days, name: "aucun jour", form: { "session_days[weekdays][]": [""] } },
  { ...days, name: "un dimanche", form: { "session_days[weekdays][]": ["", "7"] } },
  { ...days, name: "sans le champ des jours", form: {} },
  {
    ...days,
    name: "jours d'une classe archivée",
    path: "/classrooms/C3e9Arch111111/session_days",
    form: { "session_days[weekdays][]": ["", "2"] },
  },
  {
    ...days,
    name: "premiers jours",
    role: "teacher_no_days",
    path: `${TLE_D}/session_days`,
    form: { "session_days[weekdays][]": ["", "6"] },
  },

  { ...remind, name: "relancer la classe", path: `${C3E1}/assignments/DevCours111111/reminder` },
  { ...remind, name: "relancer sans échéance", path: `${C3E1}/assignments/DevSans1111111/reminder` },
  { ...remind, name: "relancer après l'échéance", path: `${C3E1}/assignments/DevPasse111111/reminder` },
  { ...remind, name: "relancer pour un devoir retiré", path: `${C3E1}/assignments/DevArch1111111/reminder` },
  { ...remind, name: "relancer pour le devoir d'une autre classe", path: `${C3E1}/assignments/DevTrois211111/reminder` },
  { ...remind, name: "relancer une classe archivée", path: "/classrooms/C3e9Arch111111/assignments/DevCours111111/reminder" },
  { ...remind, name: "relancer pour une autre matière", role: "teacher_no_days", path: `${TLE_D}/assignments/DevTeD11111111/reminder` },
  {
    ...assign,
    name: "assigner à une classe d'un autre établissement",
    path: "/classrooms/C3eA1111111111/assignments",
    form: exercise("PoidsX5z111111"),
  },
  { ...assign, name: "un élève assigne", role: "student", form: exercise("PoidsX5z111111") },
  { ...assign, name: "l'éducateur assigne", role: "school_educator", form: exercise("PoidsX5z111111") },
  { ...assign, name: "la direction assigne", role: "school_head", form: exercise("PoidsX5z111111") },
  { ...assign, name: "classe inconnue", path: "/classrooms/inconnue/assignments", form: exercise("PoidsX5z111111") },
  { ...assign, name: "clé très longue", form: exercise("a".repeat(300)) },
  { ...assign, name: "clé vide", form: exercise("") },
  { ...firstDays, name: "jours répétés", form: { ...exercise("CeX1z111111111"), "assignment[weekdays][]": ["", "4", "4", "1"] } },
  { ...firstDays, name: "jour écrit 04", form: { ...exercise("CeX1z111111111"), "assignment[weekdays][]": ["", "04"] } },
  { ...firstDays, name: "jour zéro", form: { ...exercise("CeX1z111111111"), "assignment[weekdays][]": ["", "0"] } },
  { ...firstDays, name: "jour qui n'est pas un nombre", form: { ...exercise("CeX1z111111111"), "assignment[weekdays][]": ["", "lundi"] } },
  { ...firstDays, name: "jour à virgule", form: { ...exercise("CeX1z111111111"), "assignment[weekdays][]": ["", "2.5"] } },
  {
    ...firstDays,
    name: "un jour bon et un jour impossible",
    form: { ...exercise("CeX1z111111111"), "assignment[weekdays][]": ["", "2", "9"] },
  },
  { ...archive, name: "l'équipe retire un devoir", role: "team_content", form: inClass },
  { ...archive, name: "la direction retire un devoir", role: "school_head", form: inClass },
  { ...archive, name: "devoir inconnu", path: "/assignments/inconnu/archive", form: inClass },
  { ...batch, name: "envoi du même exercice deux fois", form: { "exercise_public_ids[]": ["PoidsX5z111111", "PoidsX5z111111"] } },
  { ...batch, name: "envoi avec des identifiants vides", form: { "exercise_public_ids[]": ["", " "] } },
  { ...batch, name: "envoi d'un exercice inconnu", form: { "exercise_public_ids[]": ["inconnu"] } },
  { ...batch, name: "l'équipe envoie plusieurs exercices", role: "team_content", form: { "exercise_public_ids[]": ["PoidsX5z111111"] } },
  { ...batch, name: "la direction envoie plusieurs exercices", role: "school_head", form: { "exercise_public_ids[]": ["PoidsX5z111111"] } },
  { ...batch, name: "envoi avec une échéance illisible", form: { "exercise_public_ids[]": ["PoidsX5z111111"], expected_due_on: "demain" } },
  { ...batch, name: "envoi avec une échéance vide", form: { "exercise_public_ids[]": ["PoidsX5z111111"], expected_due_on: "" } },
  { ...days, name: "jours répétés et en désordre", form: { "session_days[weekdays][]": ["", "4", "2", "4"] } },
  { ...days, name: "jours qui ne sont pas des nombres", form: { "session_days[weekdays][]": ["", "lundi"] } },
  { ...days, name: "les mêmes jours", form: { "session_days[weekdays][]": ["", "1", "4"] } },
  { ...days, name: "la direction change les jours", role: "school_head", form: { "session_days[weekdays][]": ["", "2"] } },
  { ...days, name: "l'équipe change les jours", role: "team_field", form: { "session_days[weekdays][]": ["", "2"] } },
  {
    ...days,
    name: "jours d'une classe où l'on n'enseigne pas",
    path: "/classrooms/C5e11111111111/session_days",
    form: { "session_days[weekdays][]": ["", "2"] },
  },
  { ...remind, name: "l'équipe relance", role: "team_content", path: `${C3E1}/assignments/DevCours111111/reminder` },
  { ...remind, name: "la direction relance", role: "school_head", path: `${C3E1}/assignments/DevCours111111/reminder` },
  { ...remind, name: "relancer pour un devoir inconnu", path: `${C3E1}/assignments/inconnu/reminder` },
  {
    ...batch,
    name: "envoi à une classe d'un autre établissement",
    path: "/classrooms/C3eA1111111111/assignment_batches",
    form: { "exercise_public_ids[]": ["PoidsX5z111111"] },
  },
  {
    ...days,
    name: "jours d'une classe d'un autre établissement",
    path: "/classrooms/C3eA1111111111/session_days",
    form: { "session_days[weekdays][]": ["", "2"] },
  },
] satisfies readonly Action[]

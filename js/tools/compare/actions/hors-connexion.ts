import { keyGenerator, offlinePackSigner } from "@lnclass/rails-compat"
import type { Action } from "../lib/compare.ts"
import { setting } from "../lib/settings.ts"

const NOW = new Date(setting("LNCLASS_FROZEN_NOW"))
const minutesAgo = (minutes: number): Date => new Date(NOW.getTime() - minutes * 60_000)
const signer = offlinePackSigner(keyGenerator(setting("SECRET_KEY_BASE")))
const [AWA, YANN] = [18, 19]

// Les exercices de la graine : leur numéro, l'empreinte de leur paquet (GET /exercises/:public_id/offline_pack) et leur première question.
const THALES = { id: 25, publicId: "ThaX8z11111111", digest: "0748cf377d4960b0", firstQuestion: 132 }
const THALES_DONE = { id: 18, publicId: "ThaX1z11111111", digest: "a8a2407eee13d344", firstQuestion: 97 }
const WEIGHTS = { id: 14, publicId: "PoidsX5z111111", digest: "2791a4edf57643b4", firstQuestion: 73 }
const CELL = { id: 36, publicId: "CeX1z111111111", digest: "11d4e7687695b9f9", firstQuestion: 187 }
const DRAFT = { id: 41, publicId: "BrouX1z1111111", digest: "0000000000000000", firstQuestion: 1 }
type Exercise = typeof THALES

const token = ({ id, digest }: Exercise, studentId = AWA, issuedAt = minutesAgo(60)): string =>
  signer.sign({ studentId, exerciseId: id, digest, issuedAt }, issuedAt)

type Answers = Readonly<Record<string, { display_order: readonly string[] } | { response_text: string }>>
const CHOICES: Answers = Object.fromEntries([132, 133, 134, 135, 136].map((id) => [id, { display_order: ["1"] }]))
const MIXED: Answers = {
  73: { response_text: "8,5" },
  74: { response_text: "12" },
  76: { display_order: ["0"] },
  77: { display_order: ["2", "0", "3", "1"] },
  78: { display_order: ["0"] },
}

type Copy = {
  name: string
  exercise: Exercise
  role?: "student" | "student_new" | "teacher" | "school_head" | "team_admin" | "visitor"
  answers?: Answers
}
type Fields = Partial<Record<"client_copy_id" | "pack_token" | "started_at" | "submitted_at" | "score_percent", string>>

/** La même copie, en champs Rails (« copies[][…] ») et dans le corps de l'API, où une question porte son rang et non son identifiant. */
function send({ name, exercise, role = "student", answers = {} }: Copy, fields: Fields = {}): Action {
  const copy = {
    client_copy_id: "3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f0001",
    exercise_public_id: exercise.publicId,
    pack_token: token(exercise),
    started_at: minutesAgo(10).toISOString(),
    submitted_at: minutesAgo(1).toISOString(),
    ...fields,
  }
  const posed = Object.entries(answers).map(([id, answer]): [string, string | readonly string[]] =>
    "display_order" in answer
      ? [`copies[][answers][${id}][display_order][]`, answer.display_order]
      : [`copies[][answers][${id}][response_text]`, answer.response_text],
  )
  const byRank = Object.fromEntries(Object.entries(answers).map(([id, answer]) => [Number(id) - exercise.firstQuestion + 1, answer]))
  return {
    name,
    role,
    method: "POST",
    path: "/offline_copies",
    form: Object.fromEntries([...Object.entries(copy).map(([field, value]) => [`copies[][${field}]`, value] as const), ...posed]),
    json: { copies: [{ ...copy, answers: byRank }] },
  }
}

export default [
  send({ name: "copie rendue hors ligne", exercise: THALES, answers: CHOICES }, { score_percent: "100" }),
  send({ name: "copie de toutes les sortes de questions, une autre en cours", exercise: WEIGHTS, answers: MIXED }),
  send({ name: "copie vide", exercise: THALES }),
  send(
    { name: "copie datée hors de la fenêtre du paquet", exercise: THALES, answers: CHOICES },
    { started_at: minutesAgo(9999).toISOString(), submitted_at: minutesAgo(-9999).toISOString() },
  ),
  send({ name: "exercice déjà fait", exercise: THALES_DONE }),
  send(
    { name: "copie d'un autre élève de la classe", exercise: THALES, role: "student_new", answers: CHOICES },
    { pack_token: token(THALES, YANN) },
  ),
  send({ name: "question étrangère à l'exercice", exercise: THALES, answers: { 73: { response_text: "8,5" } } }),
  send({ name: "choix hors de la feuille", exercise: THALES, answers: { 132: { display_order: ["9"] } } }),
  send({ name: "identifiant illisible", exercise: THALES }, { client_copy_id: "pas-un-uuid" }),
  send({ name: "date illisible", exercise: THALES }, { submitted_at: "hier" }),
  send({ name: "jeton d'un autre élève", exercise: THALES }, { pack_token: token(THALES, YANN) }),
  send({ name: "jeton d'un autre exercice", exercise: THALES }, { pack_token: token(WEIGHTS) }),
  send({ name: "jeton altéré", exercise: THALES }, { pack_token: `${token(THALES)}x` }),
  send({ name: "jeton de plus de 30 jours", exercise: THALES }, { pack_token: token(THALES, AWA, minutesAgo(31 * 24 * 60)) }),
  send({ name: "exercice modifié depuis", exercise: THALES }, { pack_token: token({ ...THALES, digest: "0000000000000000" }) }),
  send({ name: "exercice retiré", exercise: DRAFT }),
  send({ name: "exercice d'une autre série", exercise: CELL }),
  send({ name: "exercice inconnu", exercise: { ...THALES, publicId: "inconnu1111111" } }),
  send({ name: "enseignant refusé", exercise: THALES, role: "teacher" }),
  send({ name: "caractère nul dans l'exercice", exercise: { ...THALES, publicId: "ThaX\u00008z" }, answers: CHOICES }),
  send({ name: "caractère nul dans une réponse", exercise: WEIGHTS, answers: { 73: { response_text: "8\u00005" } } }),
  send({ name: "réponse très longue", exercise: WEIGHTS, answers: { 73: { response_text: "8".repeat(5000) } } }),
  send({ name: "ordre d'affichage qui n'est pas un nombre", exercise: THALES, answers: { 132: { display_order: ["un", "-1", "1.5"] } } }),
  send({ name: "même choix deux fois", exercise: THALES, answers: { 132: { display_order: ["1", "1"] } } }),
  send({ name: "identifiant en majuscules", exercise: THALES }, { client_copy_id: "3F2B8A1E-5C4D-4E6F-9A7B-1C2D3E4F0001" }),
  send({ name: "identifiant entouré d'espaces", exercise: THALES }, { client_copy_id: " 3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f0001\n" }),
  send({ name: "jeton trop long", exercise: THALES }, { pack_token: "a".repeat(2001) }),
  send({ name: "jeton vide", exercise: THALES }, { pack_token: "" }),
  send({ name: "jeton venu du futur", exercise: THALES }, { pack_token: token(THALES, AWA, minutesAgo(-60)) }),
  send({ name: "dates sans fuseau", exercise: THALES }, { started_at: "2026-12-10T08:00:00", submitted_at: "2026-12-10 08:05" }),
  send({ name: "jour seul", exercise: THALES }, { started_at: "2026-12-10", submitted_at: "2026-12-10" }),
  send(
    { name: "rendue avant d'être commencée", exercise: THALES },
    { started_at: minutesAgo(1).toISOString(), submitted_at: minutesAgo(10).toISOString() },
  ),
  send({ name: "date vide", exercise: THALES }, { started_at: "" }),
  send({ name: "direction refusée", exercise: THALES, role: "school_head" }),
  send({ name: "équipe refusée", exercise: THALES, role: "team_admin" }),
  send({ name: "visiteur", exercise: THALES, role: "visitor" }),
  { name: "pas une liste", role: "student", method: "POST", path: "/offline_copies", form: { copies: "texte" } },
  { name: "une liste de textes", role: "student", method: "POST", path: "/offline_copies", form: { "copies[]": ["texte"] } },
  {
    name: "plus de 20 copies",
    role: "student",
    method: "POST",
    path: "/offline_copies",
    form: { "copies[][client_copy_id]": Array.from({ length: 21 }, () => "3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f0001") },
    json: { copies: Array.from({ length: 21 }, () => ({ client_copy_id: "3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f0001" })) },
  },
] satisfies readonly Action[]

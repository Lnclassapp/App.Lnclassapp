import type { Action } from "../lib/compare.ts"

type Answer = Readonly<Record<string, string | readonly string[]>>
// L'exercice de la copie 7 (« masse et poids ») : trois nombres, un choix, un ordre, un vrai ou faux. Rails attend l'identifiant de la
// question, Node son rang.
const QUESTIONS = [73, 74, 75, 76, 77, 78]
const copy = (...answers: readonly (Answer | null)[]) => ({
  form: Object.fromEntries(
    answers.flatMap((answer, rank) =>
      Object.entries(answer ?? {}).map(([field, value]) => [
        `copy[answers][${QUESTIONS[rank]}][${field}]${typeof value === "string" ? "" : "[]"}`,
        value,
      ]),
    ),
  ),
  json: { answers: Object.fromEntries(answers.flatMap((answer, rank) => (answer ? [[String(rank + 1), answer]] : []))) },
})
const text = (value: string): Answer => ({ response_text: value })
const order = (...ranks: readonly string[]): Answer => ({ display_order: ranks })
const PARTIAL = copy(text("12"), text(""), null, order("1"), order("2", "0", "3", "1"), order("0"))

const start = (id: string) => ({ role: "student", method: "POST", path: `/exercises/${id}/sessions` }) as const
const send = (id: string) => ({ role: "student", method: "POST", path: `/sessions/${id}/copy` }) as const
const hint = (id: string, question: number, number: number) =>
  ({
    role: "student",
    method: "POST",
    path: `/exercise_sessions/${id}/hints`,
    form: { question_id: String(question) },
    json: { number },
  }) as const

export default [
  { ...start("ThaX8z11111111"), name: "commencer un exercice" },
  { ...start("ThaX2z11111111"), name: "exercice d'un devoir" },
  { ...start("ThaX1oz1111111"), name: "exercice de toute la leçon" },
  { ...start("PoidsX5z111111"), name: "reprendre la copie en cours" },
  { ...start("PoidsX5z111111"), name: "recommencer une copie en cours", form: { restart: "true" } },
  { ...start("ThaX1z11111111"), name: "refaire", form: { restart: "true" } },
  { ...start("CeX4z111111111"), name: "brouillon", role: "student_tle" },
  { ...start("CeX5z111111111"), name: "archivé", role: "student_tle" },
  { ...start("ArchX1z1111111"), name: "leçon archivée" },
  { ...start("CeX1z111111111"), name: "autre niveau" },
  { ...start("inconnu1111111"), name: "inconnu" },
  { ...start("ThaX8z11111111"), name: "enseignant", role: "teacher" },
  { ...start("CeX1z111111111"), name: "élève de terminale", role: "student_tle" },

  { ...send("Copie7z1111111"), ...PARTIAL, name: "copie incomplète" },
  {
    ...send("Copie7z1111111"),
    ...copy(text("8,5"), text("250"), text("4.5"), order("1"), order("0", "1", "2", "3"), order("0")),
    name: "copie complète",
  },
  { ...send("Copie7z1111111"), ...copy(text("1"), text("1"), text("1")), name: "copie fausse" },
  { ...send("Copie7z1111111"), name: "copie vide", json: { answers: {} } },
  { ...send("Copie7z1111111"), ...copy(text("huit"), text("250")), name: "un nombre écrit en lettres" },
  { ...send("Copie7z1111111"), ...copy(text("8,5"), text("9".repeat(201))), name: "réponse trop longue" },
  { ...send("Copie7z1111111"), ...copy(null, null, null, order("0", "1")), name: "deux choix pour un" },
  { ...send("Copie7z1111111"), ...copy(null, null, null, null, order("0", "1")), name: "ordre incomplet" },
  { ...send("Copie7z1111111"), ...copy(null, null, null, order("9")), name: "choix hors de la question" },
  { ...send("Copie1z1111111"), ...PARTIAL, name: "copie déjà envoyée" },
  { ...send("Copie23z111111"), ...PARTIAL, name: "copie d'un autre" },
  { ...send("Copie7z1111111"), ...PARTIAL, name: "enseignant", role: "teacher" },
  { ...send("inconnu1111111"), ...PARTIAL, name: "copie inconnue" },

  { ...send("Copie7z1111111"), ...copy(text("   "), text("\u00a0")), name: "réponses faites d'espaces" },
  { ...send("Copie7z1111111"), ...copy(text("😀".repeat(150))), name: "150 signes hors du plan de base" },
  { ...send("Copie7z1111111"), ...copy(text("1e2"), text("+4,5"), text("-0")), name: "nombres écrits autrement" },
  { ...send("Copie7z1111111"), ...copy(text("1 000,5"), text("1/2"), text("5 kg")), name: "nombres avec espace, fraction, unité" },
  { ...send("Copie7z1111111"), ...copy(null, null, null, null, order("0", "0", "1", "2")), name: "étape répétée" },
  { ...send("Copie7z1111111"), ...copy(null, null, null, order("-1")), name: "choix négatif" },
  { ...send("Copie7z1111111"), ...copy(null, null, null, order("un")), name: "choix en lettres" },
  { ...send("Copie7z1111111"), ...copy(null, null, null, order("")), name: "choix vide" },
  { ...send("Copie7z1111111"), ...copy({ display_order: "1" }), name: "un choix pour un nombre" },
  { ...send("Copie7z1111111"), ...copy(null, null, null, { display_order: "1" }), name: "choix sans liste" },
  { ...send("Copie7z1111111"), ...copy({ response_text: ["1", "2"] }), name: "nombre en liste" },
  { ...send("Copie7z1111111"), form: { "copy[answers]": "x" }, json: { answers: "x" }, name: "réponses d'une autre forme" },
  { ...send("Copie7z1111111"), ...PARTIAL, name: "direction", role: "school_head" },
  { ...send("Copie7z1111111"), ...PARTIAL, name: "équipe", role: "team_admin" },
  { ...start("ThaX1z11111111"), name: "refaire, autre valeur", form: { restart: "1" } },
  { ...start("PoidsX5z111111"), name: "équipe", role: "team_admin" },

  { ...hint("Copie7z1111111", 73, 1), name: "question sans indice" },
  { ...hint("Copie7z1111111", 198, 3), name: "question d'un autre exercice" },
  { ...hint("Copie25z111111", 198, 3), name: "ouvrir un indice", role: "student_tle" },
  { ...hint("Copie25z111111", 196, 1), name: "copie en cours, question sans indice", role: "student_tle" },
  { ...hint("Copie25z111111", 73, 9), name: "copie en cours, question inconnue", role: "student_tle" },
  { ...hint("Copie2oz111111", 198, 3), name: "copie rendue", role: "student_tle" },
  { ...hint("Copie23z111111", 1, 1), name: "copie d'un autre" },
  { ...hint("Copie2oz111111", 198, 3), name: "enseignant", role: "teacher" },
] satisfies readonly Action[]

import type { Action } from "../lib/compare.ts"

/** La version lue sur la fiche d'Awa, la seule personne déjà suivie. */
const READ = "2026-12-16T10:30:00.000000Z"
const AWA = "Awa11111111111"
const YANN = "Yann1111111111"

const step = (name: string, id: string, form: Action["form"], role: Action["role"] = "team_admin"): Action => ({
  name,
  role,
  method: "PATCH",
  path: `/teams/dashboard/users/${id}/interview`,
  ...(form ? { form } : {}),
})

export default [
  step("contacter une personne jamais suivie", YANN, { step: "contacted", notes: "", version: "" }),
  step("contacter avec des notes saisies", YANN, { step: "contacted", notes: "Rappeler samedi.\r\nPréfère WhatsApp.", version: "" }),
  step("contacter de nouveau sans changer les notes", AWA, { step: "contacted", notes: "Aime les fiches courtes.", version: READ }),
  step("entretien fait avec des notes", YANN, { step: "interviewed", notes: "Révise le soir.", version: "" }, "team_field"),
  step("entretien fait de nouveau", AWA, { step: "interviewed", notes: "Aime les fiches courtes.", version: READ }, "team_content"),
  step("écrire des notes", YANN, { step: "notes", notes: "  Espaces gardés ?  ", version: "" }),
  step("remplacer les notes", AWA, { step: "notes", notes: "Aime les exercices longs.", version: READ }),
  step("effacer les notes", AWA, { step: "notes", notes: "", version: READ }),
  step("notes d'espaces", AWA, { step: "notes", notes: "   ", version: READ }),
  step("notes de 2 000 caractères", AWA, { step: "notes", notes: "é".repeat(2000), version: READ }),
  step("notes de 2 001 caractères", AWA, { step: "notes", notes: "é".repeat(2001), version: READ }),
  step("contacter avec des notes trop longues", YANN, { step: "contacted", notes: "n".repeat(2001), version: "" }),
  step("entretien avec des notes trop longues", YANN, { step: "interviewed", notes: "n".repeat(2001), version: "" }),
  step("étape notes sans texte", AWA, { step: "notes", version: READ }),
  step("étape inconnue", AWA, { step: "autre", notes: "x", version: READ }),
  step("sans étape", AWA, { notes: "x", version: READ }),
  step("version périmée", AWA, { step: "notes", notes: "Écrase", version: "2026-12-15T10:30:00.000000Z" }),
  step("version illisible", AWA, { step: "notes", notes: "Écrase", version: "hier" }),
  step("version absente alors que la fiche existe", AWA, { step: "notes", notes: "Écrase" }),
  step("version vide alors que la fiche existe", AWA, { step: "contacted", notes: "", version: "" }),
  step("version d'une fiche qui n'existe pas", YANN, { step: "contacted", notes: "", version: READ }),
  step("suivre un enseignant", "Koffi111111111", { step: "contacted", notes: "", version: "" }),
  step("personne inconnue", "inconnue111111", { step: "contacted", notes: "", version: "" }),
  step("compte anonymisé", "Anonyme1111111", { step: "contacted", notes: "", version: "" }),
  step("notes de 2 000 émojis", AWA, { step: "notes", notes: "📚".repeat(2000), version: READ }),
  step("notes en liste", AWA, { step: "notes", "notes[]": ["a", "b"], version: READ }),
  step("notes dans un objet, contacté", YANN, { step: "contacted", "notes[a]": "x", version: "" }),
  step("étape en liste", AWA, { "step[]": "contacted", notes: "x", version: READ }),
  step("étape en majuscules", AWA, { step: "Contacted", notes: "x", version: READ }),
  step("version en liste", AWA, { step: "notes", notes: "Écrase", "version[]": READ }),
  step("version d'espaces", YANN, { step: "contacted", notes: "", version: "   " }),
  step("version au même instant, avec décalage", AWA, { step: "notes", notes: "Même instant", version: "2026-12-16T11:30:00+01:00" }),
  step("version sans fraction", AWA, { step: "notes", notes: "Même instant", version: "2026-12-16T10:30:00Z" }),
  step("version sans fuseau", AWA, { step: "notes", notes: "Même instant", version: "2026-12-16T10:30:00" }),
  step("version avec une espace à la place du T", AWA, { step: "notes", notes: "Écrase", version: "2026-12-16 10:30:00Z" }),
  step("version au jour seul", AWA, { step: "notes", notes: "Écrase", version: "2026-12-16" }),
  step("version au 31 février", AWA, { step: "notes", notes: "Écrase", version: "2026-02-31T10:30:00Z" }),
  step("version à 24 h", AWA, { step: "notes", notes: "Écrase", version: "2026-12-15T24:00:00Z" }),
  step("aucun champ", AWA, {}),
  step("un équipier ne se suit pas", "Moussa11111111", { step: "contacted", notes: "", version: "" }),
  step("la direction n'y a pas droit", AWA, { step: "contacted", notes: "", version: READ }, "school_head"),
  step("l'enseignant n'y a pas droit", AWA, { step: "contacted", notes: "", version: READ }, "teacher"),
  step("l'élève n'y a pas droit", AWA, { step: "contacted", notes: "", version: READ }, "student"),
  step("le visiteur se connecte d'abord", AWA, { step: "contacted", notes: "", version: READ }, "visitor"),
] satisfies readonly Action[]

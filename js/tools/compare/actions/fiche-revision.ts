import type { Action } from "../lib/compare.ts"

const WEIGHT = "/courses/masse-et-poids-d-un-corps/notions/masse-et-poids-d-un-corps"
const MASS = { path: `${WEIGHT}-la-masse-d-un-corps/practice_check`, digest: "8c081a4e9a8efcb4" }
const CENTRE = {
  path: "/courses/barycentre-et-lignes-de-niveaux/notions/barycentre-et-lignes-de-niveaux-barycentre-de-deux-points-ponderes/practice_check",
  digest: "6e4f5dc295c75ca9",
}
const check = ({ path, digest }: typeof MASS, form: Readonly<Record<string, string>> = {}) =>
  ({ role: "student", method: "POST", path, form: { digest, ...form } }) as const
const RIGHT = {
  "answers[0][blanks][0]": "4,2",
  "answers[0][blanks][1]": "3 000",
  "answers[1][blanks][0]": "4.1",
  "answers[2][ids][]": "1",
}

export default [
  { ...check(MASS, RIGHT), name: "s'entraîner" },
  { ...check(MASS, { "answers[0][blanks][0]": "9", "answers[1][blanks][0]": "abc" }), name: "réponses fausses" },
  { ...check(MASS), name: "sans réponse" },
  { ...check({ ...MASS, digest: "0000000000000000" }, RIGHT), name: "fiche modifiée entre-temps" },
  { ...check(MASS, RIGHT), name: "enseignant", role: "teacher" },
  { ...check(MASS, RIGHT), name: "équipe", role: "team_content" },
  { ...check(MASS, RIGHT), name: "direction", role: "school_head" },
  { ...check(MASS, RIGHT), name: "autre niveau", role: "student_tle" },
  { ...check(MASS, RIGHT), name: "déconnecté", role: "visitor" },
  { ...check(CENTRE), name: "élève de troisième, leçon de terminale" },
  { ...check(CENTRE), name: "équipe, leçon de terminale", role: "team_admin" },
  { ...check({ ...MASS, path: "/courses/thales/notions/thales-theoreme-de-thales/practice_check" }), name: "notion sans entraînement" },
  {
    ...check({ ...MASS, path: "/courses/la-cellule/notions/la-cellule-une-notion-en-brouillon/practice_check" }),
    name: "brouillon",
    role: "teacher",
  },
  { ...check({ ...MASS, path: "/courses/thales/notions/inconnue/practice_check" }), name: "notion inconnue" },
  { ...check(MASS, { "answers[0][blanks][0]": "   ", "answers[2][ids][]": "" }), name: "réponses blanches" },
  { ...check(MASS, { "answers[2][ids][]": "99" }), name: "proposition hors de la question" },
  { ...check(MASS, { "answers[2][ids]": "1" }), name: "proposition sans liste" },
  { ...check(MASS, { "answers[0]": "4,2" }), name: "réponse d'une autre forme" },
  { ...check(MASS, { answers: "x" }), name: "réponses d'une autre forme" },
  { ...check(MASS, { "answers[9][blanks][0]": "4,2" }), name: "question inconnue" },
  { ...check(MASS, { "answers[0][blanks][0]": "9".repeat(5000) }), name: "réponse très longue" },
  { ...check({ ...MASS, digest: "" }, RIGHT), name: "sans empreinte" },
] satisfies readonly Action[]

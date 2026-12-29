import type { Action } from "../lib/compare.ts"

const TLE_D = "/salle-de-revision/classe/CTeD1111111111/seances"
const LIVE = `${TLE_D}/SeanceCours111`
const GRADED = `${TLE_D}/SeanceNotee111`
const FREE = `${TLE_D}/SeanceFinie111`
const PRIVATE = "/salle-de-revision/privees/SaLLeBac111111/seances/SeancePrivee11"
const GUEST = "/salle-de-revision/invite/SaLLeBac111111/seances/SeancePrivee11"

const save = { role: "student_tle", method: "PATCH", path: `${LIVE}/copie` } as const
const publish = { role: "teacher", method: "PATCH", path: `${FREE}/corrige` } as const
/** Le navigateur envoie sa copie en JSON, le numéro de version en nombre. */
const copy = (revision: number | null, answers: Readonly<Record<string, string | string[]>>) => ({
  form: {
    ...(revision === null ? {} : { revision: String(revision) }),
    ...Object.fromEntries(Object.entries(answers).map(([key, value]) => [`answers[${key}]${Array.isArray(value) ? "[]" : ""}`, value])),
  },
  json: { ...(revision === null ? {} : { revision }), answers },
})
/** Seul dans son formulaire, un groupe perdrait son nom en passant au JSON de l'API. */
const key = (entries: Readonly<Record<string, string>>) => ({
  form: Object.fromEntries(Object.entries(entries).map(([name, value]) => [`entries[${name}]`, value])),
  json: { entries },
})
const grade = { role: "teacher", method: "PATCH", path: `${FREE}/notes/Aminata1111111` } as const
const marks = { "marks[q1]": "correct", "marks[q2]": "wrong" }

export default [
  { ...save, name: "enregistrer sa copie", ...copy(3, { q1: "o2", q3: ["", "o1", "o2"], q5: ["noyau"] }) },
  { ...save, name: "version dépassée", ...copy(1, { q1: "o2" }) },
  { ...save, name: "sans numéro de version", ...copy(null, { q1: "o2" }) },
  { ...save, name: "question inconnue", ...copy(3, { q99: "o2" }) },
  { ...save, name: "réponse trop longue", ...copy(3, { q5: ["x".repeat(2001)] }) },
  { ...save, name: "avant l'heure", path: `${TLE_D}/SeanceVenir111/copie`, ...copy(1, { q1: "o2" }) },
  { ...save, name: "après la fin", path: `${FREE}/copie`, ...copy(3, { q1: "Trop tard." }) },
  { ...save, name: "dans une salle privée", path: `${PRIVATE}/copie`, ...copy(1, { q1: "Un résumé." }) },
  { ...save, name: "un enseignant ne compose pas", role: "teacher", ...copy(1, { q1: "o2" }) },

  { ...publish, name: "publier le corrigé", ...key({ q1: " Une division en deux cellules. ", q2: "Vrai" }) },
  { ...publish, name: "corrigé incomplet", ...key({ q1: "Une division.", q2: "" }) },
  { ...publish, name: "corrigé vide", ...key({ q1: " ", q2: "" }) },
  { ...publish, name: "corrigé d'une question inconnue", ...key({ q9: "Une division." }) },
  { ...publish, name: "corrigé trop long", ...key({ q1: "x".repeat(2001) }) },
  { ...publish, name: "corrigé déjà publié", path: `${GRADED}/corrige`, ...key({ q1: "La bicouche." }) },
  { ...publish, name: "corrigé avant la fin", path: `${LIVE}/corrige`, ...key({ q1: "La bicouche." }) },
  { ...publish, name: "une participante publie", role: "student_tle", ...key({ q1: "Une division." }) },
  { ...publish, name: "l'invité publie avant la fin", role: "guest", path: `${GUEST}/corrige`, ...key({ q1: "Un résumé." }) },

  { ...grade, name: "noter une copie", form: { ...marks, comment: "  Bon début. " } },
  { ...grade, name: "noter sans appréciation", form: { ...marks, comment: "" } },
  { ...grade, name: "appréciation seule", form: { "marks[q1]": "", "marks[q2]": "", comment: "Relis la fiche." } },
  { ...grade, name: "marque inconnue", form: { "marks[q1]": "parfait", comment: "" } },
  { ...grade, name: "marque d'une question inconnue", form: { "marks[q9]": "correct", comment: "" } },
  { ...grade, name: "marques en liste", form: { "marks[]": ["correct"], comment: "" } },
  { ...grade, name: "marques en texte", form: { marks: "correct", comment: "" } },
  { ...grade, name: "appréciation trop longue", form: { ...marks, comment: "x".repeat(1001) } },
  { ...grade, name: "sans copie rendue", path: `${FREE}/notes/ELeve711111111`, form: { ...marks, comment: "Absente." } },
  { ...grade, name: "élève hors de la séance", path: `${FREE}/notes/Awa11111111111`, form: { ...marks, comment: "" } },
  { ...grade, name: "changer une appréciation automatique", path: `${GRADED}/notes/Aminata1111111`, form: { comment: "Excellent." } },
  { ...grade, name: "effacer une appréciation", path: `${GRADED}/notes/Aminata1111111`, form: { comment: "" } },
  { ...grade, name: "marquer un sujet corrigé seul", path: `${GRADED}/notes/Aminata1111111`, form: { "marks[q1]": "wrong", comment: "" } },
  { ...grade, name: "noter avant la fin", path: `${LIVE}/notes/Aminata1111111`, form: { comment: "Bien." } },
  { ...grade, name: "une élève ne note pas", role: "student_tle", path: `${FREE}/notes/ELeve711111111`, form: { comment: "Bien." } },

  { ...save, name: "version négative", ...copy(-1, { q1: "o2" }) },
  { ...save, name: "version démesurée", ...copy(99999999999, { q1: "o2" }) },
  { ...save, name: "copie vide", form: { revision: "3", "answers[q1]": "" }, json: { revision: 3, answers: { q1: "" } } },
  { ...save, name: "choix inconnu", ...copy(3, { q1: "o99" }) },
  { ...save, name: "choix unique en liste", ...copy(3, { q1: ["o1", "o2"] }) },
  { ...save, name: "choix multiple en texte", ...copy(3, { q3: "o1" }) },
  { ...save, name: "trop de choix", ...copy(3, { q3: ["o1", "o1", "o2", "o3", "o4", "o5", "o6"] }) },
  { ...save, name: "trous en trop", ...copy(3, { q5: ["noyau", "membrane", "cytoplasme"] }) },
  { ...save, name: "texte de plus de 200 caractères", ...copy(3, { q5: ["é".repeat(201)] }) },
  { ...save, name: "élève d'une autre classe", role: "student", ...copy(1, { q1: "o2" }) },
  { ...save, name: "un visiteur compose", role: "visitor", ...copy(1, { q1: "o2" }) },
  { ...save, name: "l'invité compose", role: "guest", path: `${GUEST}/copie`, ...copy(1, { q1: "o2" }) },

  { ...publish, name: "corrigé sans aucun champ", form: {} },
  { ...publish, name: "corrigé en texte", form: { entries: "Une division." } },
  { ...publish, name: "corrigé en liste", form: { "entries[]": ["Une division."] } },
  { ...publish, name: "corrigé de 2000 caractères accentués", ...key({ q1: "é".repeat(2000), q2: "Vrai" }) },
  { ...publish, name: "un enseignant d'une autre école publie", role: "school_head", ...key({ q1: "Une division.", q2: "Vrai" }) },

  { ...grade, name: "note sans aucun champ", form: {} },
  { ...grade, name: "marques sans appréciation envoyée", form: marks, json: { marks: { q1: "correct", q2: "wrong" } } },
  { ...grade, name: "appréciation de 1000 caractères accentués", form: { ...marks, comment: "é".repeat(1000) } },
  { ...grade, name: "appréciation en liste", form: { ...marks, "comment[]": ["Bien."] } },
  { ...grade, name: "marque imbriquée", form: { "marks[q1][x]": "correct", comment: "" } },
  { ...grade, name: "une seule marque", form: { "marks[q1]": "correct", comment: "" } },
  { ...grade, name: "l'invité note avant la fin", role: "guest", path: `${GUEST}/notes/Aminata1111111`, form: { comment: "Bien." } },
  { ...grade, name: "la direction note", role: "school_head", form: { ...marks, comment: "" } },
] satisfies readonly Action[]

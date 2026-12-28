import type { Action } from "../lib/compare.ts"

// L'exercice de la copie 7 (« masse et poids ») : trois nombres, un choix, un ordre, un vrai ou faux.
const answers = {
  "copy[answers][73][response_text]": "12",
  "copy[answers][74][response_text]": "",
  "copy[answers][76][display_order][]": ["1"],
  "copy[answers][77][display_order][]": ["2", "0", "3", "1"],
  "copy[answers][78][display_order][]": ["0"],
}
export default [
  { name: "commencer un exercice", role: "student", method: "POST", path: "/exercises/ThaX8z11111111/sessions" },
  { name: "reprendre la copie en cours", role: "student", method: "POST", path: "/exercises/PoidsX5z111111/sessions" },
  { name: "recommencer", role: "student", method: "POST", path: "/exercises/ThaX1z11111111/sessions", form: { restart: "true" } },
  { name: "envoyer sa copie", role: "student", method: "POST", path: "/sessions/Copie7z1111111/copy", form: answers },
  { name: "copie déjà envoyée", role: "student", method: "POST", path: "/sessions/Copie1z1111111/copy", form: answers },
] satisfies readonly Action[]

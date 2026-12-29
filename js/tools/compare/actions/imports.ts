import type { Action } from "../lib/compare.ts"

/** Les fichiers eux-mêmes : imports.test.ts. Ici, un envoi sans fichier. */
const upload = { role: "team_content", method: "POST", path: "/teams/imports" } as const

export default [
  { ...upload, name: "leçons sans fichier", form: { kind: "course" } },
  { ...upload, name: "établissements sans fichier", form: { kind: "schools" } },
  { ...upload, name: "sorte inconnue", form: { kind: "élèves" } },
  { ...upload, name: "sorte vide", form: { kind: "" } },
  { ...upload, name: "sorte dans l'adresse", path: "/teams/imports?kind=course", form: {} },
  {
    ...upload,
    name: "texte à la place des fichiers",
    form: { kind: "course", "import[files][]": ["forgé"] },
    json: { kind: "course", files: ["forgé"] },
  },
  { ...upload, name: "sans rien", form: {} },
] satisfies readonly Action[]

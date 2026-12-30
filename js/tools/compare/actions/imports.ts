import type { Action } from "../lib/compare.ts"

/** Les fichiers eux-mêmes : imports.test.ts. Ici, un envoi sans fichier. */
const upload = { role: "team_content", method: "POST", path: "/teams/imports" } as const
const kind = (value: string) => ({ "import[kind]": value })

export default [
  { ...upload, name: "leçons sans fichier", form: kind("course_tree") },
  { ...upload, name: "établissements sans fichier", form: kind("schools") },
  { ...upload, name: "DRENA sans fichier", form: kind("drenas") },
  { ...upload, name: "établissements : rôle terrain", role: "team_field", form: kind("schools") },
  { ...upload, name: "leçons : rôle terrain", role: "team_field", form: kind("course_tree") },
  { ...upload, name: "établissements : administrateur", role: "team_admin", form: kind("schools") },
  { ...upload, name: "leçons : enseignant", role: "teacher", form: kind("course_tree") },
  { ...upload, name: "leçons : visiteur", role: "visitor", form: kind("course_tree") },
  { ...upload, name: "sorte inconnue", form: kind("élèves") },
  { ...upload, name: "sorte retirée", form: kind("exercises") },
  { ...upload, name: "sorte d'un rapport sans fichier", form: kind("classrooms") },
  { ...upload, name: "sorte vide", form: kind("") },
  { ...upload, name: "sorte en liste", form: { "import[kind][]": ["schools"] } },
  { ...upload, name: "sorte dans l'adresse", path: "/teams/imports?kind=course_tree", form: {} },
  { ...upload, name: "sorte de l'adresse avant celle du formulaire", path: "/teams/imports?kind=schools", form: kind("élèves") },
  { ...upload, name: "sorte inconnue dans l'adresse, connue dans le formulaire", path: "/teams/imports?kind=x", form: kind("schools") },
  { ...upload, name: "sorte vide dans l'adresse", path: "/teams/imports?kind=", form: kind("schools") },
  {
    ...upload,
    name: "texte à la place des fichiers",
    form: { ...kind("course_tree"), "import[files][]": ["forgé"] },
  },
  { ...upload, name: "sans rien", form: {} },
] satisfies readonly Action[]

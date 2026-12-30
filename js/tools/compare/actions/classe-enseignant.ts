import type { Action } from "../lib/compare.ts"

const student = (classroom: string, publicId: string) => `/classrooms/${classroom}/students/${publicId}`
const PAUL = student("C3e11111111111", "ELeve311111111")
const remove = { role: "teacher", method: "DELETE" } as const
const changeLink = { method: "PATCH", path: "/classrooms/C3e11111111111/link" } as const
const share = { role: "teacher", method: "POST", path: "/classrooms/C3e11111111111/link-shares" } as const
export default [
  { ...remove, name: "retirer un élève", path: PAUL },
  { ...remove, name: "retirer un élève depuis sa fiche", path: PAUL, form: { origin: "file" } },
  { ...remove, name: "la direction retire un élève", role: "school_head", path: PAUL },
  { ...remove, name: "la direction retire depuis la fiche", role: "school_head", path: PAUL, form: { origin: "file" } },
  { ...remove, name: "l'équipe retire un élève", role: "team_admin", path: PAUL, form: { origin: "file" } },
  { ...remove, name: "retirer un élève déjà retiré", path: student("C3e11111111111", "issa1111111111") },
  { ...remove, name: "retirer l'élève d'une autre classe", path: student("C3e11111111111", "Jean1111111111") },
  { ...remove, name: "la direction retire d'une classe archivée", role: "school_head", path: student("C4e1Passe11111", "Mariame1111111") },
  { ...remove, name: "retirer d'une classe qui n'est pas la mienne", role: "teacher_no_days", path: PAUL },
  { ...changeLink, name: "changer le lien", role: "teacher" },
  { ...changeLink, name: "la direction change le lien", role: "school_deputy" },
  { ...changeLink, name: "l'équipe change le lien", role: "team_field" },
  { ...changeLink, name: "changer le lien d'une classe archivée", role: "teacher", path: "/classrooms/C3e9Arch111111/link" },
  { ...share, name: "partager le lien" },
  { ...share, name: "la direction partage le lien", role: "school_head" },
  { ...share, name: "partager le lien d'une classe archivée", path: "/classrooms/C3e9Arch111111/link-shares" },
  { ...remove, name: "retirer un élève inconnu", path: student("C3e11111111111", "inconnu") },
  { ...remove, name: "retirer un élève d'une classe inconnue", path: student("inconnue", "ELeve311111111") },
  { ...remove, name: "retirer depuis une origine inconnue", path: PAUL, form: { origin: "ailleurs" } },
  { ...remove, name: "un élève retire un élève", role: "student", path: PAUL },
  { ...remove, name: "l'adjoint retire un élève", role: "school_deputy", path: PAUL },
  { ...remove, name: "l'équipe des contenus retire un élève", role: "team_content", path: PAUL },
  { ...changeLink, name: "un élève change le lien", role: "student" },
  { ...changeLink, name: "changer le lien d'une classe qui n'est pas la mienne", role: "teacher_no_days" },
  { ...changeLink, name: "changer le lien d'une classe inconnue", role: "teacher", path: "/classrooms/inconnue/link" },
  { ...changeLink, name: "l'équipe des contenus change le lien", role: "team_content" },
  { ...share, name: "un élève partage le lien", role: "student" },
  { ...share, name: "l'équipe partage le lien", role: "team_field" },
  { ...share, name: "partager le lien d'une classe qui n'est pas la mienne", role: "teacher_no_days" },
  { ...share, name: "partager le lien d'une classe inconnue", path: "/classrooms/inconnue/link-shares" },
  {
    ...changeLink,
    name: "changer le lien d'une classe d'un autre établissement",
    role: "school_head",
    path: "/classrooms/C3eA1111111111/link",
  },
  {
    ...share,
    name: "partager le lien d'une classe d'un autre établissement",
    role: "school_head",
    path: "/classrooms/C3eA1111111111/link-shares",
  },
] satisfies readonly Action[]

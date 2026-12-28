import type { Action } from "../lib/compare.ts"

const assign = { role: "teacher", method: "POST", path: "/classrooms/C3e11111111111/assignments" } as const
const exercise = (key: string) => ({ "assignment[assignable_type]": "Exercise", "assignment[assignable_key]": key })
export default [
  { ...assign, name: "assigner un exercice", form: exercise("PoidsX5z111111") },
  { ...assign, name: "déjà assigné", form: exercise("ThaX8z11111111") },
  { ...assign, name: "exercice en brouillon", form: exercise("BrouX1z1111111") },
  {
    ...assign,
    name: "sans jours de cours",
    role: "teacher_no_days",
    path: "/classrooms/CTeD1111111111/assignments",
    form: exercise("CeX1z111111111"),
  },
  {
    name: "retirer un devoir",
    role: "teacher",
    method: "PATCH",
    path: "/assignments/DevCours111111/archive",
    form: { classroom_public_id: "C3e11111111111" },
  },
] satisfies readonly Action[]

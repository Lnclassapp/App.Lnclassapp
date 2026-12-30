import type { Action } from "../lib/compare.ts"

const invite = { method: "POST", path: "/students/class-invite" } as const

export default [
  { ...invite, name: "inviter sa classe", role: "student" },
  { ...invite, name: "inviter sa classe, terminale", role: "student_tle" },
  { ...invite, name: "nouvel élève", role: "student_new" },
  { ...invite, name: "sans classe", role: "student_no_class" },
  { ...invite, name: "classe archivée", role: "student_archived" },
  { ...invite, name: "enseignant", role: "teacher" },
  { ...invite, name: "direction", role: "school_head" },
  { ...invite, name: "équipe", role: "team_admin" },
  { ...invite, name: "déconnecté", role: "visitor" },
] satisfies readonly Action[]

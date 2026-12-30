import type { Action } from "../lib/compare.ts"

const withdraw = (name: string, role: Action["role"], message: string): Action => ({
  name,
  role,
  method: "POST",
  path: `/announcements/${message}/withdrawal`,
})
const dismissal = (name: string, method: "POST" | "DELETE", role: Action["role"], message: string): Action => ({
  name,
  role,
  method,
  path: `/announcements/${message}/dismissal`,
})

export default [
  withdraw("l'équipe retire celle d'un enseignant", "team_admin", "MsgCLasses1111"),
  withdraw("la direction retire celle de son enseignant", "school_head", "MsgCLasses1111"),
  withdraw("la direction ne retire pas celle de l'équipe", "school_head", "MsgELeves11111"),
  withdraw("l'équipe retire une programmée", "team_content", "MsgProgramme11"),
  withdraw("un brouillon ne se retire pas", "team_admin", "MsgBrouiLLon11"),
  withdraw("déjà retirée", "team_admin", "MsgRetire11111"),
  withdraw("archivée", "team_admin", "MsgArchive1111"),
  withdraw("inconnue", "team_admin", "MsgInconnu1111"),
  withdraw("l'enseignant, la sienne", "teacher", "MsgCLasses1111"),
  withdraw("un élève", "student", "MsgCLasses1111"),
  dismissal("masquer", "POST", "student", "MsgCLasses1111"),
  dismissal("masquer une officielle", "POST", "student", "MsgELeves11111"),
  dismissal("masquer une illisible", "POST", "student", "MsgProfs111111"),
  dismissal("masquer une retirée", "POST", "student", "MsgRetire11111"),
  dismissal("masquer une inconnue", "POST", "student", "MsgInconnu1111"),
  dismissal("un enseignant masque une officielle", "POST", "teacher", "MsgProfs111111"),
  dismissal("un enseignant masque celle de ses classes", "POST", "teacher", "MsgCLasses1111"),
  dismissal("réafficher", "DELETE", "student", "MsgCLasses1111"),
  dismissal("réafficher une officielle", "DELETE", "student", "MsgELeves11111"),
  dismissal("la direction ne masque pas", "POST", "school_head", "MsgDirection11"),
  withdraw("l'équipe terrain", "team_field", "MsgCLasses1111"),
  withdraw("un visiteur", "visitor", "MsgCLasses1111"),
  withdraw("la direction, une inconnue", "school_head", "MsgInconnu1111"),
  dismissal("masquer un brouillon", "POST", "student", "MsgBrouiLLon11"),
  dismissal("masquer une programmée", "POST", "student", "MsgProgramme11"),
  dismissal("masquer une archivée", "POST", "student", "MsgArchive1111"),
  dismissal("l'équipe ne masque pas", "POST", "team_admin", "MsgELeves11111"),
  dismissal("un visiteur masque", "POST", "visitor", "MsgELeves11111"),
  dismissal("réafficher une inconnue", "DELETE", "student", "MsgInconnu1111"),
  dismissal("réafficher une illisible", "DELETE", "student", "MsgProfs111111"),
  dismissal("réafficher, enseignant", "DELETE", "teacher", "MsgCLasses1111"),
] satisfies readonly Action[]

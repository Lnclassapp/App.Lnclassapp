import type { Action } from "../lib/compare.ts"

const send = (name: string, method: Action["method"], path: string, form?: Action["form"]): Action => ({
  name,
  role: "school_head",
  method,
  path: `/school-admin${path}`,
  ...(form ? { form } : {}),
})
const removeTeacher = (name: string, id: string): Action => send(name, "DELETE", `/teachers/${id}`)
const reinstate = (name: string, id: string): Action => send(name, "POST", `/teachers/${id}/reinstatement`)
const share = (name: string, query = ""): Action => send(name, "POST", `/school/link-share${query}`)
const removeStaff = (name: string, id: string): Action => send(name, "DELETE", `/school/staff/${id}`)

/** Le rang « vie scolaire » ne retire ni ne réintègre personne ; l'adjoint, si. */
const byEveryRank = (action: Action): Action[] =>
  (["school_head", "school_deputy", "school_educator", "school_secretary"] as const).map((role) => ({
    ...action,
    role,
    name: `${action.name} (${role})`,
  }))

export default [
  ...byEveryRank(removeTeacher("retirer un enseignant et ses devoirs", "Koffi111111111")),
  removeTeacher("retirer une enseignante", "Mariam11111111"),
  removeTeacher("retirer un enseignant de deux établissements", "Serge111111111"),
  removeTeacher("retirer un enseignant déjà retiré", "CLarisse111111"),
  removeTeacher("retirer une enseignante en attente", "Brigitte111111"),
  removeTeacher("retirer une direction comme enseignant", "Censeur1111111"),
  removeTeacher("retirer un inconnu", "Inconnu1111111"),

  ...byEveryRank(reinstate("réintégrer une enseignante", "CLarisse111111")),
  reinstate("réintégrer un enseignant présent", "Koffi111111111"),
  reinstate("réintégrer un inconnu", "Inconnu1111111"),

  ...byEveryRank(share("partager le lien de l'école")),
  share("partager à un enseignant", "?teacher=Koffi111111111"),
  share("partager, enseignant vide", "?teacher="),
  share("partager à un enseignant retiré", "?teacher=CLarisse111111"),
  share("partager à un inconnu", "?teacher=Inconnu1111111"),
  share("partager, adresse forgée ignorée", "?link=https%3A%2F%2Fexemple.test&school=Autre"),

  ...byEveryRank(removeStaff("retirer une secrétaire", "Secretaire1111")),
  removeStaff("retirer un adjoint", "Censeur1111111"),
  removeStaff("se retirer soi-même", "Proviseur11111"),
  removeStaff("retirer une direction d'une autre école", "Directrice1111"),
  removeStaff("retirer une direction déjà retirée", "AncienCenseur1"),
  removeStaff("retirer un enseignant comme direction", "Koffi111111111"),
  removeStaff("retirer une direction inconnue", "Inconnu1111111"),

  share("partager, enseignant en liste", "?teacher[]=Koffi111111111"),
] satisfies readonly Action[]

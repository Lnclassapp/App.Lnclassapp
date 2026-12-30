import type { Action } from "../lib/compare.ts"

const ACCOUNTS = "/teams/accounts"
const role = "team_admin"
// Des comptes sans photo : supprimer l'un d'eux efface ses fichiers, que le comparateur ne remet pas en place.
const erase = { role, method: "POST", path: `${ACCOUNTS}/Aminata1111111/deletion` } as const
const ask = { role, method: "POST", path: `${ACCOUNTS}/Awa11111111111/deletion-request` } as const
const cancel = { role, method: "DELETE", path: `${ACCOUNTS}/Kadi1111111111/deletion-request` } as const
const reset = { role, method: "POST" } as const
const member = (publicId: string): string => `/teams/members/${publicId}/second-factor-reset`
const on = (date: string) => ({ "account_deletion[requested_on]": date })
const askedOn = (date: string) => ({ "deletion_request[requested_on]": date })

export default [
  { ...erase, name: "supprimer un compte élève", form: on("2026-12-10") },
  { ...erase, name: "supprimer un compte dont la demande attend", path: `${ACCOUNTS}/Kadi1111111111/deletion`, form: on("2026-12-14") },
  { ...erase, name: "supprimer : sans date", form: on("") },
  { ...erase, name: "supprimer : date future", form: on("2027-01-05") },
  { ...erase, name: "supprimer : date illisible", form: on("hier") },
  { ...erase, name: "supprimer : formulaire absent", form: {} },
  { ...erase, name: "supprimer : date du jour", form: on("2026-12-16") },
  { ...erase, name: "supprimer : date ancienne", form: on("2020-01-01") },
  { ...erase, name: "supprimer un enseignant", path: `${ACCOUNTS}/Mariam11111111/deletion`, form: on("2026-12-10") },
  { ...erase, name: "supprimer un compte de la direction", path: `${ACCOUNTS}/Proviseur11111/deletion`, form: on("2026-12-10") },
  { ...erase, name: "supprimer un compte de l'équipe", path: `${ACCOUNTS}/Fanta111111111/deletion`, form: on("2026-12-10") },
  { ...erase, name: "supprimer un compte déjà effacé", path: `${ACCOUNTS}/Anonyme1111111/deletion`, form: on("2026-12-10") },
  { ...erase, name: "supprimer un compte inconnu", path: `${ACCOUNTS}/inconnu/deletion`, form: on("2026-12-10") },
  { ...erase, name: "supprimer : rôle contenus", role: "team_content", form: on("2026-12-10") },
  { ...erase, name: "supprimer : jour qui n'existe pas", form: on("2026-02-30") },
  { ...erase, name: "supprimer : date très longue", form: on("2026-12-10".repeat(200)) },
  { ...erase, name: "supprimer : date avec heure et espaces", form: on(" 2026-12-10T23:30:00 ") },
  { ...erase, name: "supprimer : date à la française", form: on("10/12/2026") },
  { ...erase, name: "supprimer : rôle terrain", role: "team_field", form: on("2026-12-10") },
  { ...erase, name: "supprimer : élève", role: "student", form: on("2026-12-10") },
  { ...erase, name: "supprimer : direction", role: "school_head", form: on("2026-12-10") },
  { ...erase, name: "supprimer : visiteur", role: "visitor", form: on("2026-12-10") },
  { ...ask, name: "noter une demande", form: askedOn("2026-12-10") },
  { ...ask, name: "demande : sans date", form: askedOn("") },
  { ...ask, name: "demande : date future", form: askedOn("2027-01-05") },
  { ...ask, name: "demande : date illisible", form: askedOn("hier") },
  { ...ask, name: "demande : formulaire absent", form: {} },
  { ...ask, name: "demande : une autre attend déjà", path: `${ACCOUNTS}/Kadi1111111111/deletion-request`, form: askedOn("2026-12-10") },
  { ...ask, name: "demande : enseignant", path: `${ACCOUNTS}/Koffi111111111/deletion-request`, form: askedOn("2026-12-10") },
  { ...ask, name: "demande : compte effacé", path: `${ACCOUNTS}/Anonyme1111111/deletion-request`, form: askedOn("2026-12-10") },
  { ...ask, name: "demande : compte inconnu", path: `${ACCOUNTS}/inconnu/deletion-request`, form: askedOn("2026-12-10") },
  { ...ask, name: "demande : rôle terrain", role: "team_field", form: askedOn("2026-12-10") },
  { ...ask, name: "demande : jour qui n'existe pas", form: askedOn("2026-02-30") },
  { ...ask, name: "demande : date ancienne", form: askedOn("0001-01-01") },
  { ...ask, name: "demande : année sans fin", form: askedOn("99999-01-01") },
  { ...ask, name: "demande : enseignant connecté", role: "teacher", form: askedOn("2026-12-10") },
  { ...cancel, name: "annuler une demande" },
  { ...cancel, name: "annuler : compte effacé", path: `${ACCOUNTS}/Anonyme1111111/deletion-request` },
  { ...cancel, name: "annuler : rôle terrain", role: "team_field" },
  { ...cancel, name: "annuler : élève", role: "student" },
  { ...cancel, name: "annuler : aucune demande", path: `${ACCOUNTS}/Awa11111111111/deletion-request` },
  { ...cancel, name: "annuler : compte inconnu", path: `${ACCOUNTS}/inconnu/deletion-request` },
  { ...cancel, name: "annuler : rôle contenus", role: "team_content" },
  { ...reset, name: "réinitialiser le double facteur", path: member("Fanta111111111") },
  { ...reset, name: "réinitialiser : membre sans double facteur", path: member("ines1111111111") },
  { ...reset, name: "réinitialiser le sien", path: member("Aya11111111111") },
  { ...reset, name: "réinitialiser : compte hors équipe", path: member("Koffi111111111") },
  { ...reset, name: "réinitialiser : compte inconnu", path: member("inconnu") },
  { ...reset, name: "réinitialiser : compte effacé", path: member("Anonyme1111111") },
  { ...reset, name: "réinitialiser : rôle terrain", role: "team_field", path: member("Fanta111111111") },
  { ...reset, name: "réinitialiser : enseignant connecté", role: "teacher", path: member("Fanta111111111") },
  { ...reset, name: "réinitialiser : rôle contenus", role: "team_content", path: member("Moussa11111111") },
] satisfies readonly Action[]

import type { Action } from "../lib/compare.ts"

const PIN = "2468"
const reset = { role: "visitor", method: "POST", path: "/identity/pin-reset" } as const
const signup = { role: "visitor", method: "POST", path: "/school-staff-signup" } as const
const factor = { role: "team_challenged", method: "POST", path: "/identity/second-factor" } as const
const invite = { role: "team_admin", method: "POST", path: "/teams/invitations" } as const
const TEAM = "/invitations/invitation-equipe-0000000000000001"
const STAFF = "/invitations/invitation-direction-00000000001"
const accept = { role: "visitor", method: "POST" } as const
const resets = (contact: string, code: string, pin = "1357", confirmation = pin) => ({
  "pin_reset[contact]": contact,
  "pin_reset[code]": code,
  "pin_reset[pin]": pin,
  "pin_reset[pin_confirmation]": confirmation,
})
const person = { last_name: "Traoré", first_name: "Salif", gender: "male", pin: PIN, pin_confirmation: PIN }
const fields = (model: string, values: Record<string, string>) =>
  Object.fromEntries(Object.entries(values).map(([field, value]) => [`${model}[${field}]`, value]))
const invited = (values: Partial<typeof person> = {}) => fields("invitation", { ...person, ...values })
const staff = { ...person, contact: "0799999999", school_code: "pamers", position: "deputy" }
const register = (values: Partial<typeof staff> = {}) => fields("school_staff_registration", { ...staff, ...values })
const codeFor = (id: string) => ({ method: "POST", path: `/accounts/${id}/pin-recovery-codes` }) as const

export default [
  // 480803 : le code de la clé fictive JBSWY3DPEHPK3PXP à l'heure figée du comparateur.
  { ...factor, name: "bon code", form: { "second_factor[code]": "480803" } },
  { ...factor, name: "code avec espace", form: { "second_factor[code]": "480 803" } },
  { ...factor, name: "mauvais code", form: { "second_factor[code]": "000000" } },
  { ...factor, name: "code vide", form: { "second_factor[code]": "" } },
  { ...factor, name: "code de secours inconnu", form: { "second_factor[code]": "abcdefghjk" } },
  { ...factor, name: "code de secours mal écrit", form: { "second_factor[code]": "zzzz-zzzz" } },
  { ...factor, name: "pas encore activé", role: "team_unverified", form: { "second_factor[code]": "480803" } },
  { ...factor, name: "déjà vérifié", role: "team_admin", form: { "second_factor[code]": "480803" } },
  { ...factor, name: "élève", role: "student", form: { "second_factor[code]": "480803" } },
  {
    name: "activation, mauvais code",
    role: "team_unverified",
    method: "POST",
    path: "/identity/second-factor/enrollment",
    form: { "second_factor[code]": "000000" },
  },
  {
    name: "activation, code vide",
    role: "team_unverified",
    method: "POST",
    path: "/identity/second-factor/enrollment",
    form: { "second_factor[code]": "" },
  },
  {
    name: "activation, déjà faite",
    role: "team_challenged",
    method: "POST",
    path: "/identity/second-factor/enrollment",
    form: { "second_factor[code]": "480803" },
  },
  { ...reset, name: "bon code", form: resets("0100000002", "2468 2468") },
  { ...reset, name: "mauvais code", form: resets("0100000002", "11111111") },
  { ...reset, name: "compte sans code", form: resets("0100000001", "24682468") },
  { ...reset, name: "numéro inconnu", form: resets("0199999999", "24682468") },
  { ...reset, name: "confirmation différente", form: resets("0100000002", "24682468", "1357", "1358") },
  { ...reset, name: "code et PIN mal écrits", form: resets("12", "123", "12a") },
  { ...reset, name: "champs vides", form: resets("", "", "") },
  { ...reset, name: "déjà connecté", role: "student", form: resets("0100000002", "24682468") },
  { ...signup, name: "quatrième direction", form: register() },
  { ...signup, name: "établissement sans direction", form: register({ school_code: "FAMMBY", position: "educator" }) },
  { ...signup, name: "second chef", form: register({ school_code: "fammby", position: "head" }) },
  { ...signup, name: "code inconnu", form: register({ school_code: "aaaaaa" }) },
  { ...signup, name: "code d'un brouillon", form: register({ school_code: "sagune" }) },
  { ...signup, name: "code d'un établissement fermé", form: register({ school_code: "vepxrt" }) },
  { ...signup, name: "code mal écrit", form: register({ school_code: "12" }) },
  { ...signup, name: "numéro pris", form: register({ school_code: "fammby", contact: "0100000001" }) },
  { ...signup, name: "fonction forgée", form: register({ school_code: "fammby", position: "boss" }) },
  { ...signup, name: "PIN différents", form: register({ school_code: "fammby", pin_confirmation: "1357" }) },
  {
    ...signup,
    name: "champs vides",
    form: register({
      last_name: "",
      first_name: "",
      gender: "",
      contact: "",
      pin: "",
      pin_confirmation: "",
      school_code: "",
      position: "",
    }),
  },
  { ...signup, name: "déjà connecté", role: "teacher", form: register() },
  { ...accept, name: "équipe", path: TEAM, form: invited() },
  { ...accept, name: "direction", path: STAFF, form: invited({ gender: "female" }) },
  {
    ...accept,
    name: "champs vides",
    path: TEAM,
    form: invited({ last_name: "", first_name: "", gender: "", pin: "", pin_confirmation: "" }),
  },
  { ...accept, name: "PIN différents", path: STAFF, form: invited({ pin_confirmation: "1357" }) },
  { ...accept, name: "révoquée", path: "/invitations/invitation-revoquee-000000000001", form: invited() },
  { ...accept, name: "expirée", path: "/invitations/invitation-expiree-0000000000001", form: invited() },
  { ...accept, name: "inconnue", path: "/invitations/invitation-inconnue-000000000001", form: invited() },
  { ...accept, name: "déjà connecté", role: "student", path: TEAM, form: invited() },
  { ...codeFor("Awa11111111111"), name: "enseignant, son élève", role: "teacher" },
  { ...codeFor("Jean1111111111"), name: "enseignant, élève d'un autre", role: "teacher" },
  { ...codeFor("issa1111111111"), name: "enseignant, élève parti", role: "teacher" },
  { ...codeFor("Mariam11111111"), name: "enseignant, un collègue", role: "teacher" },
  { ...codeFor("Awa11111111111"), name: "admin, un élève", role: "team_admin" },
  { ...codeFor("Fanta111111111"), name: "admin, un membre de l'équipe", role: "team_admin" },
  { ...codeFor("Aya11111111111"), name: "admin, soi-même", role: "team_admin" },
  { ...codeFor("Koffi111111111"), name: "terrain, un enseignant", role: "team_field" },
  { ...codeFor("Fanta111111111"), name: "terrain, un membre de l'équipe", role: "team_field" },
  { ...codeFor("Awa11111111111"), name: "contenu", role: "team_content" },
  { ...codeFor("Awa11111111111"), name: "direction", role: "school_head" },
  { ...codeFor("Awa11111111111"), name: "élève", role: "student_new" },
  { ...invite, name: "nouveau membre", form: { "invitation[contact]": "07 99 99 99 98", "invitation[team_role]": "content" } },
  { ...invite, name: "numéro mal écrit", form: { "invitation[contact]": "12", "invitation[team_role]": "field" } },
  { ...invite, name: "champs vides", form: { "invitation[contact]": "", "invitation[team_role]": "" } },
  { ...invite, name: "rôle forgé", form: { "invitation[contact]": "0799999998", "invitation[team_role]": "boss" } },
  { ...invite, name: "compte existant", form: { "invitation[contact]": "0100000001", "invitation[team_role]": "field" } },
  { ...invite, name: "invitation en attente", form: { "invitation[contact]": "0700000021", "invitation[team_role]": "field" } },
  { ...invite, name: "invitation expirée", form: { "invitation[contact]": "0700000024", "invitation[team_role]": "field" } },
  { ...invite, name: "terrain", role: "team_field", form: { "invitation[contact]": "0799999998", "invitation[team_role]": "field" } },
] satisfies readonly Action[]

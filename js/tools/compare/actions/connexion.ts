import type { Action } from "../lib/compare.ts"

const PIN = "2468"
const enter = { role: "visitor", method: "POST", path: "/session" } as const
const known = { role: "visitor_known_device", method: "POST" } as const
const student = { role: "visitor", method: "POST", path: "/student" } as const
const teacher = { role: "visitor", method: "POST", path: "/teacher" } as const
const AWA = "AppareiLAwa111"
const YANN = "AppareiLYann11"

export default [
  { ...enter, name: "bon PIN d'un élève", form: { "session[contact]": "0100000001", "session[pin]": PIN } },
  { ...enter, name: "bon PIN d'un enseignant", form: { "session[contact]": "05 00 00 00 01", "session[pin]": PIN } },
  { ...enter, name: "bon PIN d'une direction", form: { "session[contact]": "0700000011", "session[pin]": PIN } },
  { ...enter, name: "équipe, double facteur à faire", form: { "session[contact]": "0700000001", "session[pin]": PIN } },
  { ...enter, name: "équipe, double facteur à activer", form: { "session[contact]": "0700000004", "session[pin]": PIN } },
  { ...enter, name: "direction archivée", form: { "session[contact]": "0700000016", "session[pin]": PIN } },
  { ...enter, name: "mauvais PIN", form: { "session[contact]": "0100000001", "session[pin]": "1111" } },
  { ...enter, name: "PIN vide", form: { "session[contact]": "0100000001", "session[pin]": "" } },
  { ...enter, name: "PIN trop court", form: { "session[contact]": "0100000001", "session[pin]": "12" } },
  { ...enter, name: "numéro inconnu", form: { "session[contact]": "0199999999", "session[pin]": PIN } },
  { ...enter, name: "numéro mal écrit", form: { "session[contact]": "12", "session[pin]": PIN } },
  { ...enter, name: "numéro seul", form: { "session[contact]": "0100000001" } },
  { ...enter, name: "numéro seul, inconnu", form: { "session[contact]": "0199999999" } },
  { ...enter, name: "numéro vide", form: { "session[contact]": "" } },
  { ...enter, name: "PIN sans numéro retenu", form: { "session[pin]": PIN } },
  { ...enter, name: "déjà connecté", role: "student", form: { "session[contact]": "0500000001", "session[pin]": PIN } },
  { ...enter, name: "entrée d'un appareil inconnu", form: { "session[device_account]": AWA, "session[pin]": PIN } },
  { ...known, name: "entrée connue, bon PIN", path: "/session", form: { "session[device_account]": AWA, "session[pin]": PIN } },
  { ...known, name: "entrée connue, mauvais PIN", path: "/session", form: { "session[device_account]": AWA, "session[pin]": "1111" } },
  { ...known, name: "entrée connue, PIN vide", path: "/session", form: { "session[device_account]": AWA, "session[pin]": "" } },
  { ...known, name: "entrée connue par /student", path: "/student", form: { "session[device_account]": YANN, "session[pin]": PIN } },
  {
    ...known,
    name: "entrée connue par /student, mauvais PIN",
    path: "/student",
    form: { "session[device_account]": YANN, "session[pin]": "1111" },
  },
  { ...known, name: "élève connu par /teacher", path: "/teacher", form: { "session[device_account]": AWA, "session[pin]": PIN } },
  { name: "oublier une entrée", role: "visitor_known_device", method: "DELETE", path: `/known_device_accounts/${AWA}` },
  { name: "oublier une entrée étrangère", role: "visitor", method: "DELETE", path: `/known_device_accounts/${AWA}` },
  { ...student, name: "bon PIN", form: { "student_entry[contact]": "0100000001", "student_entry[pin]": PIN } },
  { ...student, name: "mauvais PIN", form: { "student_entry[contact]": "0100000001", "student_entry[pin]": "1111" } },
  { ...student, name: "numéro seul", form: { "student_entry[contact]": "0100000001" } },
  { ...student, name: "numéro seul, nouveau", form: { "student_entry[contact]": "0199999999" } },
  { ...student, name: "numéro d'un enseignant", form: { "student_entry[contact]": "0500000001" } },
  { ...student, name: "enseignant, bon PIN", form: { "student_entry[contact]": "0500000001", "student_entry[pin]": PIN } },
  { ...student, name: "numéro mal écrit", form: { "student_entry[contact]": "12" } },
  { ...student, name: "numéro vide", form: { "student_entry[contact]": "" } },
  {
    ...student,
    name: "lien de classe, bon PIN",
    form: { "student_entry[contact]": "0100000005", "student_entry[pin]": PIN, "student_entry[link_token]": "506fbc77107f" },
  },
  {
    ...student,
    name: "lien de classe, nouveau numéro",
    form: { "student_entry[contact]": "0199999999", "student_entry[link_token]": "506fbc77107f" },
  },
  {
    ...student,
    name: "lien de classe inconnu",
    form: { "student_entry[contact]": "0199999999", "student_entry[link_token]": "aaaaaaaaaaaa" },
  },
  { ...student, name: "déjà connecté", role: "student", form: { "student_entry[contact]": "0100000002", "student_entry[pin]": PIN } },
  { ...teacher, name: "bon PIN", form: { "session[contact]": "0500000001", "session[pin]": PIN } },
  { ...teacher, name: "mauvais PIN", form: { "session[contact]": "0500000001", "session[pin]": "1111" } },
  { ...teacher, name: "numéro seul", form: { "session[contact]": "0500000001" } },
  { ...teacher, name: "numéro seul, nouveau", form: { "session[contact]": "0599999999" } },
  { ...teacher, name: "numéro d'un élève", form: { "session[contact]": "0100000001" } },
  { ...teacher, name: "élève, bon PIN", form: { "session[contact]": "0100000001", "session[pin]": PIN } },
  { ...teacher, name: "numéro mal écrit", form: { "session[contact]": "12" } },
  { ...teacher, name: "déjà connecté", role: "teacher", form: { "session[contact]": "0500000002", "session[pin]": PIN } },
  { name: "se déconnecter", role: "student", method: "DELETE", path: "/session" },
  { name: "se déconnecter, enseignant", role: "teacher", method: "DELETE", path: "/session" },
  { name: "se déconnecter, équipe", role: "team_admin", method: "DELETE", path: "/session" },
] satisfies readonly Action[]

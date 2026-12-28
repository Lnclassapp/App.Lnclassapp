import type { Action } from "../lib/compare.ts"

const enter = { role: "visitor", method: "POST", path: "/session" } as const
export default [
  { ...enter, name: "bon PIN d'un élève", form: { "session[contact]": "0100000001", "session[pin]": "2468" } },
  { ...enter, name: "bon PIN d'un enseignant", form: { "session[contact]": "05 00 00 00 01", "session[pin]": "2468" } },
  { ...enter, name: "équipe, double facteur à faire", form: { "session[contact]": "0700000001", "session[pin]": "2468" } },
  { ...enter, name: "mauvais PIN", form: { "session[contact]": "0100000001", "session[pin]": "1111" } },
  { ...enter, name: "numéro inconnu", form: { "session[contact]": "0199999999", "session[pin]": "2468" } },
  { ...enter, name: "numéro mal écrit", form: { "session[contact]": "12", "session[pin]": "2468" } },
  { name: "se déconnecter", role: "student", method: "DELETE", path: "/session" },
] satisfies readonly Action[]

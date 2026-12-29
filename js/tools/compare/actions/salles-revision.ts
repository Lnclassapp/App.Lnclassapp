import type { Action } from "../lib/compare.ts"

const ROOM = "/salle-de-revision/privees/SaLLeBac111111"
const create = { role: "student", method: "POST", path: "/salle-de-revision/privees" } as const
const join = { role: "student", method: "POST", path: "/salle-de-revision/rejoindre" } as const
const invite = { role: "student_tle", method: "POST", path: `${ROOM}/invitations` } as const
const revoke = { role: "student_tle", method: "DELETE" } as const
const member = { role: "student_tle", method: "PATCH", path: `${ROOM}/membres/ELeve711111111` } as const
const pilot = { role: "team_admin", method: "PATCH", path: "/teams/study-room-pilot" } as const
const classroom = { scope: "classroom", key: "C3e21111111111", enabled: "1" }

export default [
  { ...create, name: "créer une salle", form: { name: "  Révisions   du BEPC " } },
  { ...create, name: "créer une salle sans nom", form: { name: "   " } },
  { ...create, name: "nom trop long", form: { name: "x".repeat(121) } },
  { ...create, name: "élève hors du pilote", role: "student_no_class", form: { name: "Révisions" } },
  { ...create, name: "un enseignant crée une salle", role: "teacher", form: { name: "Révisions" } },
  { ...join, name: "code mal formé", form: { code: "inconnu" } },
  { ...join, name: "code bien formé mais inconnu", form: { code: "0123456789abcdef" } },
  { ...join, name: "code d'enseignant inconnu", role: "visitor", form: { code: "0123456789abcdef".repeat(3) } },
  { ...invite, name: "nommer un invité vide", form: { role: "teacher", guest_name: " " } },
  { ...invite, name: "nom d'invité trop long", form: { role: "teacher", guest_name: "x".repeat(121) } },
  { ...invite, name: "rôle inconnu", form: { role: "parent" } },
  { ...invite, name: "inviter dans la salle d'un autre", role: "student", form: { role: "student" } },
  { ...revoke, name: "retirer une invitation", path: `${ROOM}/invitations/invELeve111111`, form: {} },
  { ...revoke, name: "retirer un invité déjà entré", path: `${ROOM}/invitations/invProf1111111`, form: {} },
  { ...revoke, name: "retirer deux fois", path: `${ROOM}/invitations/invRetiree1111`, form: {} },
  { ...revoke, name: "invitation inconnue", path: `${ROOM}/invitations/inconnue`, form: {} },
  { ...member, name: "nommer administrateur", form: { operation: "promote" } },
  { ...member, name: "retirer le rôle", form: { operation: "demote" } },
  { ...member, name: "retirer un membre", form: { operation: "remove" } },
  { ...member, name: "opération inconnue", form: { operation: "ban" } },
  { ...member, name: "membre déjà retiré", path: `${ROOM}/membres/ELeve811111111`, form: { operation: "remove" } },
  { ...member, name: "le propriétaire se retire", path: `${ROOM}/membres/Aminata1111111`, form: { operation: "remove" } },
  { ...member, name: "un non-membre retire", role: "student", form: { operation: "remove" } },
  { ...pilot, name: "ouvrir une classe", form: classroom },
  { ...pilot, name: "ouvrir une classe depuis son établissement", form: { ...classroom, school: "EcoPaLmiers111" } },
  { ...pilot, name: "fermer une classe", form: { ...classroom, key: "C3e11111111111", enabled: "0" } },
  { ...pilot, name: "ouvrir un niveau", form: { scope: "level", key: "3eme", enabled: "1" } },
  { ...pilot, name: "fermer un niveau déjà fermé", form: { scope: "level", key: "tle", enabled: "0" } },
  { ...pilot, name: "valeur inconnue", form: { ...classroom, enabled: "oui" } },
  { ...pilot, name: "portée inconnue", form: { ...classroom, scope: "school" } },
  { ...pilot, name: "classe inconnue", form: { ...classroom, key: "inconnue" } },
  { ...pilot, name: "classe archivée", form: { ...classroom, key: "C3e9Arch111111" } },
  { ...pilot, name: "le terrain ne règle pas le pilote", role: "team_field", form: classroom },
] satisfies readonly Action[]

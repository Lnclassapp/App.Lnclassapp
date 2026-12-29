import type { Action } from "../lib/compare.ts"

const PALMIERS = "/teams/schools/EcoPaLmiers111"
const FLAMBOYANTS = "/teams/schools/EcoFLamboya111"
const LAGUNE = "/teams/schools/EcoLagune11111"
const PORT = "/teams/schools/EcoPort1111111"
const UNKNOWN = "/teams/schools/EcoInconnu1111"

type Form = Action["form"]
const send = (name: string, method: Action["method"], path: string, form?: Form): Action => ({
  name,
  role: "team_admin",
  method,
  path,
  ...(form ? { form } : {}),
})

const add = (name: string, level: string, series = "", school = PALMIERS): Action =>
  send(name, "POST", `${school}/level-classrooms`, { level, series })
const remove = (name: string, id: string, school = PALMIERS): Action => send(name, "DELETE", `${school}/level-classrooms/${id}`)
const archive = (name: string, id: string, school = PALMIERS): Action => send(name, "PATCH", `${school}/classroom-archivals/${id}/archive`)
const restore = (name: string, id: string, school = PALMIERS): Action => send(name, "PATCH", `${school}/classroom-archivals/${id}/restore`)
const archiveLevel = (name: string, level: string, school = PALMIERS): Action => send(name, "POST", `${school}/level-archivals`, { level })
const settings = (name: string, suffix: string, max: string, id = "C3e11111111111", school = PALMIERS): Action =>
  send(name, "PATCH", `${school}/classroom-settings/${id}`, {
    "classroom_settings[suffix]": suffix,
    "classroom_settings[max_students]": max,
  })
const invite = (name: string, contact: string, position: string, school = PALMIERS): Action =>
  send(name, "POST", `${school}/staff-invitations`, { "invitation[contact]": contact, "invitation[position]": position })
const position = (name: string, id: string, value: string, school = PALMIERS): Action =>
  send(name, "PATCH", `${school}/staff/${id}/position`, { "staff_position[position]": value })
const restoreStaff = (name: string, id: string, school = PALMIERS): Action => send(name, "POST", `${school}/staff/${id}/restoration`)
const removeStaff = (name: string, id: string, school = PALMIERS): Action => send(name, "DELETE", `${school}/staff/${id}`)

export default [
  add("ajouter une classe", "6eme"),
  { ...add("ajouter une classe, équipe contenus", "6eme"), role: "team_content" },
  { ...add("ajouter une classe, équipe terrain", "6eme"), role: "team_field" },
  add("ajouter une classe à la suite, malgré une archivée", "3eme"),
  add("ajouter une classe dans sa série", "tle", "d"),
  add("ajouter une classe sans série à un niveau à séries", "tle"),
  add("ajouter une classe d'une série fermée au niveau", "3eme", "d"),
  add("ajouter une classe d'une série non reliée", "tle", "a"),
  add("ajouter une classe, niveau inconnu", "inconnu"),
  add("ajouter une classe, série inconnue", "tle", "inconnue"),
  add("ajouter une classe à un brouillon", "6eme", "", LAGUNE),
  add("ajouter une classe à un inactif", "6eme", "", PORT),
  add("ajouter une classe du second cycle au collège", "tle", "d", FLAMBOYANTS),
  add("ajouter une classe après un nom libre", "3eme", "", FLAMBOYANTS),
  add("ajouter une classe, établissement inconnu", "6eme", "", UNKNOWN),

  remove("retirer la dernière classe vide", "C5e11111111111"),
  remove("retirer la dernière classe d'une série", "C2ndA111111111"),
  remove("retirer une classe avec élèves", "C3e21111111111"),
  remove("retirer une classe qui n'est pas la dernière", "C3e11111111111"),
  remove("retirer une classe archivée", "C3e9Arch111111"),
  remove("retirer une classe d'une année passée", "C4e1Passe11111"),
  remove("retirer une classe d'un inactif", "CPortD11111111", PORT),
  remove("retirer une classe d'un autre établissement", "C6eA1111111111"),
  remove("retirer une classe au nom libre", "C6eA1111111111", FLAMBOYANTS),
  remove("retirer une classe inconnue", "CInconnue11111"),

  archive("archiver une classe peuplée", "C3e11111111111"),
  { ...archive("archiver une classe, équipe terrain", "C3e11111111111"), role: "team_field" },
  archive("archiver une classe d'un inactif", "CPortD11111111", PORT),
  archive("archiver une classe déjà archivée", "C3e9Arch111111"),
  archive("archiver une classe d'un autre établissement", "C6eA1111111111"),
  archive("archiver une classe d'une année passée", "C1eD1Passe1111"),
  archive("archiver, établissement inconnu", "C3e11111111111", UNKNOWN),
  restore("restaurer une classe", "C3e9Arch111111"),
  restore("restaurer une classe active", "C3e11111111111"),
  restore("restaurer une classe d'une année passée", "C4e1Passe11111"),
  restore("restaurer une classe d'un autre établissement", "C3e9Arch111111", FLAMBOYANTS),

  archiveLevel("archiver un niveau", "3eme"),
  archiveLevel("archiver un niveau à séries", "tle"),
  archiveLevel("archiver un niveau d'une classe", "5eme"),
  archiveLevel("archiver un niveau sans classe active", "4eme"),
  archiveLevel("archiver un niveau inconnu", "inconnu"),
  archiveLevel("archiver un niveau, établissement inconnu", "3eme", UNKNOWN),

  settings("renommer une classe et changer son plafond", "A", "90"),
  { ...settings("modifier une classe, équipe terrain", "A", "90"), role: "team_field" },
  settings("classe enregistrée sans changement", "1", "80"),
  settings("classe, suffixe d'espaces", " ", "80"),
  settings("classe, nom déjà pris", "2", "80"),
  settings("classe, nom d'une archivée", "9", "80"),
  settings("classe, suffixe trop long", "Excellence longue", "80"),
  settings("classe à série, suffixe trop long", "Excellence", "80", "CTeD1111111111"),
  settings("classe, suffixe à symboles", "<b>", "80"),
  settings("classe, plafond trop haut", "1", "151"),
  settings("classe, plafond nul", "1", "0"),
  settings("classe, plafond absent", "1", ""),
  settings("classe, plafond en lettres", "1", "dix"),
  settings("classe, plafond à virgule", "1", "80.5"),
  settings("classe, plafond sous l'effectif", "1", "5"),
  settings("classe, plafond égal à l'effectif", "1", "9"),
  settings("classe, suffixe et plafond faux", "", "0"),
  settings("classe, nom libre remplacé", "2", "80", "C6eA1111111111", FLAMBOYANTS),
  settings("classe d'un inactif", "2", "80", "CPortD11111111", PORT),
  settings("classe archivée entre-temps", "8", "80", "C3e9Arch111111"),
  settings("classe d'une année passée", "2", "80", "C4e1Passe11111"),
  settings("classe d'un autre établissement", "2", "80", "C6eA1111111111"),
  settings("classe, établissement inconnu", "2", "80", "C3e11111111111", UNKNOWN),

  invite("inviter un éducateur", "07 99 00 00 09", "educator"),
  { ...invite("inviter, équipe terrain", "0799000009", "secretary"), role: "team_field" },
  { ...invite("inviter, équipe contenus", "0799000009", "secretary"), role: "team_content" },
  { ...invite("inviter, équipe contenus, établissement inconnu", "0799000009", "secretary", UNKNOWN), role: "team_content" },
  invite("inviter après une invitation annulée", "0700000023", "deputy"),
  invite("inviter après une invitation expirée", "0700000024", "deputy"),
  invite("inviter, invitation en attente", "0700000022", "educator"),
  invite("inviter, compte existant", "0500000001", "educator"),
  invite("inviter, numéro mal formé", "08 11 22 33 44", "educator"),
  invite("inviter, numéro absent", "", "educator"),
  invite("inviter, fonction absente", "0799000009", ""),
  invite("inviter, fonction inconnue", "0799000009", "teacher"),
  invite("inviter un chef, déjà un actif", "0799000009", "head"),
  invite("inviter un chef, compte existant", "0500000001", "head"),
  invite("inviter le premier chef d'un établissement", "0799000009", "head", PORT),
  invite("inviter, brouillon", "0799000009", "head", LAGUNE),
  invite("inviter, privé", "0799000009", "deputy", FLAMBOYANTS),
  invite("inviter, établissement inconnu", "0799000009", "educator", UNKNOWN),
  invite("inviter, tout absent", "", ""),

  position("changer une fonction", "Secretaire1111", "educator"),
  { ...position("changer une fonction, équipe terrain", "Secretaire1111", "deputy"), role: "team_field" },
  { ...position("changer une fonction, équipe contenus", "Secretaire1111", "deputy"), role: "team_content" },
  position("fonction inchangée", "Secretaire1111", "secretary"),
  position("deux chefs à la fois", "Censeur1111111", "head"),
  position("le chef change de fonction", "Proviseur11111", "deputy"),
  position("fonction absente", "Censeur1111111", ""),
  position("fonction inconnue", "Censeur1111111", "teacher"),
  position("fonction d'une direction retirée", "AncienCenseur1", "educator"),
  position("fonction d'une autre école", "Directrice1111", "deputy"),
  position("fonction d'un compte inconnu", "Inconnu1111111", "deputy"),
  position("fonction, établissement inconnu", "Censeur1111111", "deputy", UNKNOWN),

  restoreStaff("restaurer une direction", "AncienCenseur1"),
  { ...restoreStaff("restaurer, équipe terrain", "AncienCenseur1"), role: "team_field" },
  { ...restoreStaff("restaurer, équipe contenus", "AncienCenseur1"), role: "team_content" },
  restoreStaff("restaurer une direction active", "Censeur1111111"),
  restoreStaff("restaurer une direction d'une autre école", "AncienCenseur1", FLAMBOYANTS),
  restoreStaff("restaurer un enseignant", "Koffi111111111"),

  removeStaff("retirer une direction", "Educateur11111"),
  { ...removeStaff("retirer, équipe terrain", "Proviseur11111"), role: "team_field" },
  { ...removeStaff("retirer, équipe contenus", "Educateur11111"), role: "team_content" },
  removeStaff("retirer une directrice", "Directrice1111", FLAMBOYANTS),
  removeStaff("retirer une direction déjà retirée", "AncienCenseur1"),
  removeStaff("retirer une direction d'une autre école", "Directrice1111"),
  removeStaff("retirer, établissement inconnu", "Educateur11111", UNKNOWN),

  send("ajouter une classe, niveau en liste", "POST", `${PALMIERS}/level-classrooms`, { "level[]": ["6eme"] }),
  send("archiver un niveau, en liste", "POST", `${PALMIERS}/level-archivals`, { "level[]": ["3eme"] }),
  send("archiver un niveau, sans niveau", "POST", `${PALMIERS}/level-archivals`, {}),
  send("réglages, suffixe en liste", "PATCH", `${PALMIERS}/classroom-settings/C3e11111111111`, {
    "classroom_settings[suffix][]": ["Z"],
    "classroom_settings[max_students]": "50",
  }),
  send("réglages, effectif en liste", "PATCH", `${PALMIERS}/classroom-settings/C3e11111111111`, {
    "classroom_settings[suffix]": "Z",
    "classroom_settings[max_students][]": ["50"],
  }),
  send("réglages, suffixe seul", "PATCH", `${PALMIERS}/classroom-settings/C3e11111111111`, { "classroom_settings[suffix]": "Z" }),
  send("réglages, aucun champ", "PATCH", `${PALMIERS}/classroom-settings/C3e11111111111`, {}),
  settings("réglages, effectif avec espaces", "1", " 60 "),
  settings("réglages, effectif en puissance", "1", "6e1"),
  send("inviter, contact en liste", "POST", `${PALMIERS}/staff-invitations`, {
    "invitation[contact][]": ["0700000099"],
    "invitation[position]": "deputy",
  }),
  send("inviter, poste en liste", "POST", `${PALMIERS}/staff-invitations`, {
    "invitation[contact]": "0700000099",
    "invitation[position][]": ["deputy"],
  }),
  send("inviter, sans poste", "POST", `${PALMIERS}/staff-invitations`, { "invitation[contact]": "0700000099" }),
  send("poste, en liste", "PATCH", `${PALMIERS}/staff/Secretaire1111/position`, { "staff_position[position][]": ["deputy"] }),
  send("poste, aucun champ", "PATCH", `${PALMIERS}/staff/Secretaire1111/position`, {}),
] satisfies readonly Action[]

import type { Action } from "../lib/compare.ts"

const send = (name: string, method: Action["method"], path: string, form?: Action["form"]): Action => ({
  name,
  role: "school_head",
  method,
  path: `/school-admin/school${path}`,
  ...(form ? { form } : {}),
})
const add = (name: string, level: string, series = "", more: Readonly<Record<string, string>> = {}): Action =>
  send(name, "POST", "/level-classrooms", { level, series, ...more })
const remove = (name: string, id: string): Action => send(name, "DELETE", `/level-classrooms/${id}`)
const archive = (name: string, id: string): Action => send(name, "PATCH", `/classroom-archivals/${id}/archive`)
const restore = (name: string, id: string): Action => send(name, "PATCH", `/classroom-archivals/${id}/restore`)
const archiveLevel = (name: string, level: string): Action => send(name, "POST", "/level-archivals", { level })
const settings = (name: string, suffix: string, max: string, id = "CTeD1111111111"): Action =>
  send(name, "PATCH", `/classroom-settings/${id}`, { "classroom_settings[suffix]": suffix, "classroom_settings[max_students]": max })

/** Le rang « vie scolaire » n'a aucun de ces gestes ; l'adjoint les a tous. */
const byEveryRank = (action: Action): Action[] =>
  (["school_head", "school_deputy", "school_educator", "school_secretary"] as const).map((role) => ({
    ...action,
    role,
    name: `${action.name} (${role})`,
  }))

export default [
  ...byEveryRank(add("ajouter une classe", "6eme")),
  add("ajouter une classe dans sa série", "tle", "c"),
  add("ajouter une classe d'une série non reliée", "tle", "a"),
  add("ajouter une classe sans série à un niveau à séries", "tle"),
  add("ajouter une classe, niveau inconnu", "inconnu"),
  add("ajouter une classe, autre établissement ignoré", "6eme", "", { school_public_id: "EcoFLamboya111" }),

  ...byEveryRank(remove("retirer la dernière classe vide", "C5e11111111111")),
  remove("retirer une classe avec élèves", "C3e21111111111"),
  remove("retirer une classe qui n'est pas la dernière", "C3e11111111111"),
  remove("retirer une classe d'un autre établissement", "C6eA1111111111"),
  remove("retirer une classe inconnue", "CInconnue11111"),

  ...byEveryRank(archive("archiver une classe peuplée", "C3e11111111111")),
  archive("archiver une classe déjà archivée", "C3e9Arch111111"),
  archive("archiver une classe d'un autre établissement", "C6eA1111111111"),
  archive("archiver une classe d'une année passée", "C1eD1Passe1111"),
  ...byEveryRank(restore("restaurer une classe", "C3e9Arch111111")),
  restore("restaurer une classe active", "C3e11111111111"),
  restore("restaurer une classe d'une année passée", "C4e1Passe11111"),

  ...byEveryRank(archiveLevel("archiver un niveau", "tle")),
  archiveLevel("archiver un niveau d'une classe", "5eme"),
  archiveLevel("archiver un niveau sans classe active", "4eme"),
  archiveLevel("archiver un niveau inconnu", "inconnu"),
  archiveLevel("archiver sans niveau", ""),

  ...byEveryRank(settings("renommer une classe et changer son plafond", "A", "60")),
  settings("classe enregistrée sans changement", "1", "80"),
  settings("classe, suffixe absent", "", "80"),
  settings("classe, nom déjà pris", "2", "80", "C3e11111111111"),
  settings("classe, suffixe trop long", "Excellence", "80"),
  settings("classe, plafond trop haut", "1", "151"),
  settings("classe, plafond en lettres", "1", "dix"),
  settings("classe, plafond sous l'effectif", "1", "3"),
  settings("classe archivée entre-temps", "8", "80", "C3e9Arch111111"),
  settings("classe d'une année passée", "2", "80", "C4e1Passe11111"),
  settings("classe d'un autre établissement", "2", "80", "C6eA1111111111"),

  send("ajouter une classe, niveau en liste", "POST", "/level-classrooms", { "level[]": ["6eme"] }),
  send("ajouter une classe, série en liste", "POST", "/level-classrooms", { level: "tle", "series[]": ["d"] }),
  send("ajouter une classe, sans champ", "POST", "/level-classrooms", {}),
  send("archiver un niveau, en liste", "POST", "/level-archivals", { "level[]": ["3eme"] }),
  send("réglages, suffixe en liste", "PATCH", "/classroom-settings/CTeD1111111111", {
    "classroom_settings[suffix][]": ["Z"],
    "classroom_settings[max_students]": "50",
  }),
  send("réglages, effectif en liste", "PATCH", "/classroom-settings/CTeD1111111111", {
    "classroom_settings[suffix]": "Z",
    "classroom_settings[max_students][]": ["50"],
  }),
  send("réglages, effectif seul", "PATCH", "/classroom-settings/CTeD1111111111", { "classroom_settings[max_students]": "50" }),
  send("réglages, aucun champ", "PATCH", "/classroom-settings/CTeD1111111111", {}),
] satisfies readonly Action[]

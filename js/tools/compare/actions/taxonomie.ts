import type { Action } from "../lib/compare.ts"

type Method = Action["method"]
const send = (name: string, method: Method, path: string, form?: Action["form"]): Action => ({
  name,
  role: "team_admin",
  method,
  path: `/teams${path}`,
  ...(form ? { form } : {}),
})
const fields = (root: string, changes: Readonly<Record<string, string>>): Record<string, string> =>
  Object.fromEntries(Object.entries(changes).map(([field, value]) => [`${root}[${field}]`, value]))

const newLevel = { name: "BTS 1", position: "8", cycle: "second" }
const addLevel = (name: string, changes: Readonly<Record<string, string>>): Action =>
  send(name, "POST", "/levels", fields("level", { ...newLevel, ...changes }))
const editLevel = (name: string, changes: Readonly<Record<string, string>>, slug = "3eme"): Action =>
  send(name, "PATCH", `/levels/${slug}`, fields("level", { name: "3ème", position: "4", cycle: "first", ...changes }))

const addSeries = (name: string, value: string): Action => send(name, "POST", "/series", { "series[name]": value })
const editSeries = (name: string, value: string, slug = "d"): Action => send(name, "PATCH", `/series/${slug}`, { "series[name]": value })

const newMaterial = { name: "Espagnol", shortname: "Esp", category: "literature" }
const addMaterial = (name: string, changes: Readonly<Record<string, string>>): Action =>
  send(name, "POST", "/materials", fields("material", { ...newMaterial, ...changes }))
const editMaterial = (name: string, changes: Readonly<Record<string, string>>, slug = "mathematiques"): Action =>
  send(
    name,
    "PATCH",
    `/materials/${slug}`,
    fields("material", { name: "Mathématiques", shortname: "Maths", category: "science", ...changes }),
  )

const link = (name: string, level: string, series: string): Action => send(name, "POST", `/levels/${level}/series`, { series_slug: series })
const plan = (name: string, line: string, publicCount: string, privateCount: string): Action =>
  send(name, "PATCH", `/classroom-plan/${line}`, fields("classroom_plan_line", { public_count: publicCount, private_count: privateCount }))

export default [
  addLevel("ajouter un niveau", {}),
  { ...addLevel("ajouter un niveau, équipe contenus", {}), role: "team_content" },
  { ...addLevel("ajouter un niveau, équipe terrain", {}), role: "team_field" },
  addLevel("niveau, nom entouré d'espaces", { name: "  BTS 1  " }),
  addLevel("niveau, nom absent", { name: "" }),
  addLevel("niveau, nom trop long", { name: "N".repeat(21) }),
  addLevel("niveau, nom de vingt lettres", { name: "N".repeat(20) }),
  addLevel("niveau, nom pris", { name: "3ème" }),
  addLevel("niveau, nom pris dans une autre casse", { name: "3ÈME" }),
  addLevel("niveau, nom sans lettre", { name: "!!!" }),
  addLevel("niveau, position en lettres", { position: "sept" }),
  addLevel("niveau, position négative", { position: "-1" }),
  addLevel("niveau, position nulle", { position: "0" }),
  addLevel("niveau, position absente", { position: "" }),
  addLevel("niveau, position à virgule", { position: "2.5" }),
  addLevel("niveau, position prise", { position: "4" }),
  addLevel("niveau, cycle absent", { cycle: "" }),
  addLevel("niveau, cycle inconnu", { cycle: "third" }),
  addLevel("niveau, tout faux", { name: "", position: "sept", cycle: "" }),
  editLevel("renommer un niveau", { name: "Troisième" }),
  editLevel("niveau enregistré sans changement", {}),
  editLevel("déplacer un niveau", { position: "9" }),
  editLevel("changer le cycle d'un niveau utilisé", { cycle: "second" }),
  editLevel("changer le cycle d'un niveau à séries", { name: "Tle", position: "7", cycle: "first" }, "tle"),
  editLevel("modifier un niveau, nom absent", { name: "" }),
  editLevel("modifier un niveau, nom pris", { name: "4ème" }),
  editLevel("modifier un niveau, position prise", { position: "1" }),
  editLevel("modifier un niveau, position en lettres", { position: "abc" }),
  editLevel("modifier un niveau inconnu", {}, "inconnu"),
  send("supprimer un niveau utilisé", "DELETE", "/levels/3eme"),
  send("supprimer un niveau au plan", "DELETE", "/levels/6eme"),
  send("supprimer un niveau inconnu", "DELETE", "/levels/inconnu"),

  addSeries("ajouter une série", "G2"),
  { ...addSeries("ajouter une série, équipe terrain", "G2"), role: "team_field" },
  addSeries("série, nom entouré d'espaces", " D "),
  addSeries("série, nom absent", ""),
  addSeries("série, nom pris", "D"),
  addSeries("série, nom pris en minuscule", "d"),
  addSeries("série, nom trop long", "S".repeat(21)),
  editSeries("renommer une série", "D1"),
  editSeries("série enregistrée sans changement", "D"),
  editSeries("modifier une série, nom absent", ""),
  editSeries("modifier une série, nom pris", "C"),
  editSeries("modifier une série inconnue", "X", "inconnue"),
  send("supprimer une série utilisée", "DELETE", "/series/d"),
  send("supprimer une série inconnue", "DELETE", "/series/inconnue"),

  addMaterial("ajouter une matière", {}),
  addMaterial("matière, autre catégorie", { category: "other" }),
  addMaterial("matière, nom court absent", { shortname: "" }),
  addMaterial("matière, nom absent", { name: "" }),
  addMaterial("matière, catégorie absente", { category: "" }),
  addMaterial("matière, catégorie inconnue", { category: "sport" }),
  addMaterial("matière, nom pris", { name: "Français" }),
  addMaterial("matière, nom court pris", { shortname: "Philo" }),
  addMaterial("matière, nom et nom court pris", { name: "SVT", shortname: "SVT" }),
  addMaterial("matière, nom trop long", { name: "N".repeat(101) }),
  addMaterial("matière, nom court trop long", { shortname: "N".repeat(21) }),
  editMaterial("renommer une matière", { name: "Maths générales", shortname: "MG" }),
  editMaterial("changer la catégorie d'une matière", { category: "literature" }),
  editMaterial("matière enregistrée sans changement", {}),
  editMaterial("modifier une matière, nom court absent", { shortname: "" }),
  editMaterial("modifier une matière, nom pris", { name: "SVT" }),
  editMaterial("modifier une matière inconnue", {}, "inconnue"),
  send("supprimer une matière utilisée", "DELETE", "/materials/mathematiques"),
  send("supprimer une matière sans cours", "DELETE", "/materials/philosophie"),
  send("supprimer une matière inconnue", "DELETE", "/materials/inconnue"),

  link("relier une série", "2nde", "d"),
  { ...link("relier une série, équipe terrain", "2nde", "d"), role: "team_field" },
  link("relier une série déjà reliée", "tle", "d"),
  link("relier une série au premier cycle", "6eme", "a"),
  link("relier à un niveau inconnu", "inconnu", "a"),
  link("relier une série inconnue", "2nde", "inconnue"),
  link("relier sans série", "2nde", ""),
  send("délier une série utilisée", "DELETE", "/levels/tle/series/d"),
  send("délier une série au plan", "DELETE", "/levels/1ere/series/a1"),
  send("délier une série non reliée", "DELETE", "/levels/2nde/series/d"),
  send("délier d'un niveau inconnu", "DELETE", "/levels/inconnu/series/d"),

  plan("plan, niveau", "3eme", "8", "3"),
  { ...plan("plan, équipe terrain", "3eme", "8", "3"), role: "team_field" },
  { ...plan("plan, équipe contenus", "3eme", "8", "3"), role: "team_content" },
  plan("plan, niveau et série", "tle/d", "5", "2"),
  plan("plan, sans changement", "3eme", "10", "4"),
  plan("plan, zéro partout", "3eme", "0", "0"),
  plan("plan, trop de classes", "3eme", "31", "4"),
  plan("plan, nombre à virgule", "3eme", "4", "2.5"),
  plan("plan, nombre négatif", "3eme", "-1", "4"),
  plan("plan, lettres et vide", "3eme", "dix", ""),
  plan("plan, niveau inconnu", "inconnu", "1", "1"),
  plan("plan, série non reliée", "tle/a", "1", "1"),
  plan("plan, niveau à séries sans série", "tle", "1", "1"),
  plan("plan, premier cycle avec série", "3eme/d", "1", "1"),

  send("niveau, nom en liste", "POST", "/levels", { "level[name][]": ["BTS 1"], "level[position]": "8", "level[cycle]": "second" }),
  send("niveau, cycle en objet", "POST", "/levels", { "level[name]": "BTS 1", "level[position]": "8", "level[cycle][x]": "second" }),
  send("niveau, un seul champ, en liste", "PATCH", "/levels/3eme", { "level[name][]": ["BTS 1"] }),
  send("niveau, position seule", "PATCH", "/levels/3eme", { "level[position]": "4" }),
  send("niveau, aucun champ", "POST", "/levels", {}),
  addLevel("niveau, position entourée d'espaces", { position: " 8 " }),
  addLevel("niveau, position signée", { position: "+8" }),
  addLevel("niveau, position avec zéros", { position: "008" }),
  addLevel("niveau, position en puissance", { position: "1e1" }),
  addLevel("niveau, position à tiret bas", { position: "1_0" }),
  addLevel("niveau, position démesurée", { position: "9".repeat(25) }),
  send("série, nom en liste", "POST", "/series", { "series[name][]": ["G2"] }),
  send("série, champ inconnu seul", "POST", "/series", { "series[slug]": "g2" }),
  send("matière, catégorie en liste", "POST", "/materials", {
    "material[name]": "Espagnol",
    "material[shortname]": "Esp",
    "material[category][]": ["literature"],
  }),
  send("matière, nom court en liste", "PATCH", "/materials/mathematiques", {
    "material[name]": "Mathématiques",
    "material[shortname][]": ["M"],
    "material[category]": "science",
  }),
  send("relier, série en liste", "POST", "/levels/2nde/series", { "series_slug[]": ["d"] }),
  send("relier, plusieurs séries en liste", "POST", "/levels/2nde/series", { "series_slug[]": ["d", "a2"] }),
  send("relier, plusieurs séries, une inconnue", "POST", "/levels/2nde/series", { "series_slug[]": ["inconnue", "d"] }),
  send("relier, plusieurs séries, la première déjà reliée", "POST", "/levels/2nde/series", { "series_slug[]": ["d", "a"] }),
  send("plan, public en liste", "PATCH", "/classroom-plan/3eme", {
    "classroom_plan_line[public_count][]": ["8"],
    "classroom_plan_line[private_count]": "3",
  }),
  send("plan, public seul", "PATCH", "/classroom-plan/3eme", { "classroom_plan_line[public_count]": "8" }),
  send("plan, aucun champ", "PATCH", "/classroom-plan/3eme", {}),
  plan("plan, espaces et signe", "3eme", " 8 ", "+3"),
] satisfies readonly Action[]

import type { Action } from "../lib/compare.ts"

const PALMIERS = "/teams/schools/EcoPaLmiers111"
const LAGUNE = "/teams/schools/EcoLagune11111"
const PORT = "/teams/schools/EcoPort1111111"
const FLAMBOYANTS = "/teams/schools/EcoFLamboya111"
const UNKNOWN = "/teams/schools/EcoInconnu1111"

const edit = (name: string, changes: Readonly<Record<string, string>>, path = PALMIERS): Action => ({
  name,
  role: "team_admin",
  method: "PATCH",
  path,
  form: Object.fromEntries(Object.entries(changes).map(([field, value]) => [`school[${field}]`, value])),
})
const classroom = (name: string, changes: Readonly<Record<string, string>>, path = PALMIERS): Action => ({
  name,
  role: "team_admin",
  method: "POST",
  path: `${path}/classrooms`,
  form: Object.fromEntries(
    Object.entries({ level_slug: "4eme", series_slug: "", name: "4e 7", max_students: "60", ...changes }).map(([field, value]) => [
      `classroom[${field}]`,
      value,
    ]),
  ),
})
const decide = (name: string, decision: string, path = `${PALMIERS}/join-requests/DemandeEco1111`): Action => ({
  name,
  role: "team_admin",
  method: "PATCH",
  path,
  form: { decision },
})
const full = {
  drena_public_id: "Drena211111111",
  name: "Collège des Palmes",
  sigle: "CDP",
  school_type: "private",
  status: "active",
  cycle: "both",
  national_code: "900777",
}

export default [
  edit("modifier tous les champs", full),
  { ...edit("modifier, équipe contenus", full), role: "team_content" },
  { ...edit("modifier, équipe terrain", full), role: "team_field" },
  edit("rendre inactif", { ...full, status: "inactive" }),
  edit("activer un brouillon", { ...full }, LAGUNE),
  edit("réactiver un inactif", { ...full }, PORT),
  edit("réduire au premier cycle", { ...full, cycle: "first" }),
  edit("nom absent", { ...full, name: "" }),
  edit("nom trop long", { ...full, name: "N".repeat(151) }),
  edit("sigle trop long", { ...full, sigle: "S".repeat(21) }),
  edit("sigle effacé", { ...full, sigle: "" }),
  edit("type inconnu", { ...full, school_type: "autre" }),
  edit("statut inconnu", { ...full, status: "autre" }),
  edit("cycle inconnu", { ...full, cycle: "autre" }),
  edit("direction régionale absente", { ...full, drena_public_id: "" }),
  edit("direction régionale inconnue", { ...full, drena_public_id: "DrenaInconnu11" }),
  edit("code national mal formé", { ...full, national_code: "12-ab" }),
  edit("code national déjà pris", { ...full, national_code: "900002" }),
  edit("code national effacé", { ...full, national_code: "" }),
  edit("établissement inconnu", full, UNKNOWN),

  { name: "désactiver", role: "team_admin", method: "PATCH", path: `${PALMIERS}/deactivate` },
  { name: "désactiver, équipe terrain", role: "team_field", method: "PATCH", path: `${FLAMBOYANTS}/deactivate` },
  { name: "désactiver un inactif", role: "team_admin", method: "PATCH", path: `${PORT}/deactivate` },
  { name: "désactiver un brouillon", role: "team_admin", method: "PATCH", path: `${LAGUNE}/deactivate` },
  { name: "désactiver un inconnu", role: "team_admin", method: "PATCH", path: `${UNKNOWN}/deactivate` },

  { name: "supprimer un brouillon vide", role: "team_admin", method: "DELETE", path: LAGUNE },
  { name: "supprimer un établissement utilisé", role: "team_admin", method: "DELETE", path: PALMIERS },
  { name: "supprimer un inactif avec classe", role: "team_admin", method: "DELETE", path: PORT },
  { name: "supprimer un inconnu", role: "team_admin", method: "DELETE", path: UNKNOWN },
  { name: "supprimer, équipe contenus", role: "team_content", method: "DELETE", path: LAGUNE },

  { name: "renouveler le code", role: "team_admin", method: "PATCH", path: `${PALMIERS}/code` },
  { name: "renouveler le code d'un inactif", role: "team_admin", method: "PATCH", path: `${PORT}/code` },
  { name: "renouveler le code d'un brouillon", role: "team_admin", method: "PATCH", path: `${LAGUNE}/code` },
  { name: "renouveler le code d'un inconnu", role: "team_admin", method: "PATCH", path: `${UNKNOWN}/code` },

  classroom("créer une classe", {}),
  { ...classroom("créer une classe, équipe terrain", {}), role: "team_field" },
  classroom("créer une classe avec série", { level_slug: "tle", series_slug: "d", name: "Tle D9" }),
  classroom("créer une classe sans effectif", { max_students: "" }),
  classroom("nom absent", { name: "" }),
  classroom("nom trop long", { name: "N".repeat(16) }),
  classroom("nom déjà pris", { level_slug: "3eme", name: "3ème 1" }),
  classroom("niveau absent", { level_slug: "" }),
  classroom("niveau inconnu", { level_slug: "cm2" }),
  classroom("série refusée au collège", { level_slug: "6eme", series_slug: "d", name: "6e 9" }),
  classroom("série absente au lycée", { level_slug: "tle", name: "Tle 9" }),
  classroom("effectif trop grand", { max_students: "151" }),
  classroom("effectif nul", { max_students: "0" }),
  classroom("effectif en lettres", { max_students: "beaucoup" }),
  classroom("lycée dans un collège", { level_slug: "tle", series_slug: "d", name: "Tle D" }, FLAMBOYANTS),
  classroom("établissement brouillon", {}, LAGUNE),
  classroom("établissement inactif", {}, PORT),
  classroom("établissement inconnu", {}, UNKNOWN),

  decide("accepter une demande", "approve"),
  decide("refuser une demande", "reject"),
  { ...decide("accepter, équipe terrain", "approve"), role: "team_field" },
  decide("décision inconnue", "autre"),
  decide("demande d'un autre établissement", "approve", `${FLAMBOYANTS}/join-requests/DemandeEco1111`),
  decide("demande déjà traitée", "approve", `${PALMIERS}/join-requests/YLrnFE6shw5t94`),
  decide("demande inconnue", "approve", `${PALMIERS}/join-requests/DemandeInc1111`),

  edit("nom fait d'espaces", { ...full, name: "   " }),
  edit("noms à remettre en forme", { ...full, name: "  Collège   des \u00a0 Palmes ", sigle: "  C  P " }),
  edit("code national à remettre en forme", { ...full, national_code: " 900 777 " }),
  edit("nom avec un caractère nul", { ...full, name: "Lycée\u0000 X" }),
  edit("un seul champ", { name: "Seul" }),
  edit("nom et code forgés", { ...full, name: "<b>École</b> & fils", public_id: "EcoVoLee111111", school_code: "AAAA1111" }),
  { ...edit("modifier, direction", full), role: "school_head" },
  { ...edit("modifier, enseignant", full), role: "teacher" },
  { name: "modifier sans aucun champ", role: "team_admin", method: "PATCH", path: PALMIERS },
  { name: "désactiver, équipe contenus", role: "team_content", method: "PATCH", path: `${PALMIERS}/deactivate` },
  { name: "désactiver, direction", role: "school_head", method: "PATCH", path: `${PALMIERS}/deactivate` },
  { name: "supprimer, équipe terrain", role: "team_field", method: "DELETE", path: LAGUNE },
  { name: "supprimer, direction", role: "school_head", method: "DELETE", path: PALMIERS },
  { name: "renouveler le code, équipe contenus", role: "team_content", method: "PATCH", path: `${PALMIERS}/code` },
  { name: "renouveler le code, direction", role: "school_head", method: "PATCH", path: `${PALMIERS}/code` },

  classroom("nom fait d'espaces", { name: "   " }),
  classroom("nom à remettre en forme", { name: "  4e   9 " }),
  classroom("nom pris, autre casse", { level_slug: "3eme", name: "3ÈME 1" }),
  classroom("effectif décimal", { max_students: "42.9" }),
  classroom("effectif négatif", { max_students: "-3" }),
  classroom("effectif suivi de lettres", { max_students: "45 élèves" }),
  classroom("effectif énorme", { max_students: "99999999999999999999" }),
  classroom("niveau entouré d'espaces", { level_slug: " 4eme " }),
  classroom("série inconnue", { level_slug: "tle", series_slug: "zz", name: "Tle Z" }),
  { ...classroom("créer une classe, équipe contenus", {}), role: "team_content" },
  { ...classroom("créer une classe, direction", {}), role: "school_head" },
  { name: "créer une classe sans aucun champ", role: "team_admin", method: "POST", path: `${PALMIERS}/classrooms` },

  { ...decide("accepter, équipe contenus", "approve"), role: "team_content" },
  { ...decide("accepter, direction", "approve"), role: "school_head" },
  { ...decide("accepter, enseignant", "approve"), role: "teacher" },
  { ...decide("décision en majuscules", "APPROVE") },
  { name: "décision absente", role: "team_admin", method: "PATCH", path: `${PALMIERS}/join-requests/DemandeEco1111` },
  decide("décision inconnue, demande traitée", "autre", `${PALMIERS}/join-requests/YLrnFE6shw5t94`),
] satisfies readonly Action[]

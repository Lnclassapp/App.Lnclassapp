import type { Action } from "../lib/compare.ts"

type Form = NonNullable<Action["form"]>
const send = (name: string, method: Action["method"], path: string, form?: Form, role: Action["role"] = "team_admin"): Action => ({
  name,
  role,
  method,
  path,
  ...(form ? { form } : {}),
})

const ABIDJAN = "Drena111111111"
const HOLIDAYS = "/teams/referential/holidays"
const holiday = (name: string, starts: string, ends: string, label: string, role?: Action["role"]): Action =>
  send(
    name,
    "POST",
    HOLIDAYS,
    { "school_holiday[starts_on]": starts, "school_holiday[ends_on]": ends, "school_holiday[label]": label },
    role,
  )
const createDrena = (name: string, value: string, role?: Action["role"]): Action =>
  send(name, "POST", "/teams/drenas", { "drena[name]": value }, role)
const renameDrena = (name: string, value: string, id = ABIDJAN, role?: Action["role"]): Action =>
  send(name, "PATCH", `/teams/drenas/${id}`, { "drena[name]": value }, role)
const generate = (name: string, role?: Action["role"]): Action =>
  send(name, "POST", "/teams/schools/classroom-generations", undefined, role)

/** selection : les filtres de la liste « Établissements », ou un seul établissement. */
const regenerate = (name: string, target: string, selection: Record<string, string>, more: Form = {}, role?: Action["role"]): Action =>
  send(
    name,
    "POST",
    "/teams/schools/code-regenerations",
    {
      "code_regeneration[target]": target,
      ...Object.fromEntries(Object.entries(more).map(([key, value]) => [`code_regeneration[${key}]`, value])),
      ...Object.fromEntries(Object.entries(selection).map(([key, value]) => [`code_regeneration[selection][${key}]`, value])),
    },
    role,
  )

export default [
  holiday("ajouter une période", "2027-02-13", "2027-02-28", "  Congés   de février "),
  holiday("une période d'un jour", "2027-05-01", "2027-05-01", "Fête du travail", "team_content"),
  holiday("une période qui en chevauche une autre", "2026-12-25", "2027-01-10", "Fêtes"),
  holiday("la fin avant le début", "2027-02-28", "2027-02-13", "Congés"),
  holiday("sans libellé", "2027-02-13", "2027-02-28", "   "),
  holiday("libellé de 61 caractères", "2027-02-13", "2027-02-28", "v".repeat(61)),
  holiday("libellé de 60 caractères", "2027-02-13", "2027-02-28", "v".repeat(60)),
  holiday("sans date", "", "", "Congés"),
  holiday("date illisible", "2027-02-31", "demain", "Congés"),
  send("période sans aucun champ", "POST", HOLIDAYS, {}),
  holiday("dates au format ISO avec l'heure", "2027-02-13T10:00:00Z", "2027-02-28T10:00:00Z", "Congés"),
  holiday("dates sans zéros", "2027-2-3", "2027-2-8", "Congés"),
  holiday("dates sans tirets", "20270213", "20270228", "Congés"),
  holiday("dates à la française", "13/02/2027", "28/02/2027", "Congés"),
  holiday("dates entourées d'espaces", " 2027-02-13 ", " 2027-02-28 ", "Congés"),
  holiday("année à cinq chiffres", "2027-02-13", "12027-02-28", "Congés"),
  holiday("libellé d'espaces insécables", "2027-02-13", "2027-02-28", "\u00a0\u00a0"),
  holiday("libellé avec retour à la ligne", "2027-02-13", "2027-02-28", "Congés\r\nde février"),
  holiday("libellé de 60 émojis", "2027-02-13", "2027-02-28", "🎉".repeat(60)),
  send("libellé en liste", "POST", HOLIDAYS, {
    "school_holiday[starts_on]": "2027-02-13",
    "school_holiday[ends_on]": "2027-02-28",
    "school_holiday[label][]": "Congés",
  }),
  holiday("l'enseignant n'ajoute pas de période", "2027-02-13", "2027-02-28", "Congés", "teacher"),
  holiday("la direction n'ajoute pas de période", "2027-02-13", "2027-02-28", "Congés", "school_head"),
  holiday("le visiteur n'ajoute pas de période", "2027-02-13", "2027-02-28", "Congés", "visitor"),
  holiday("le terrain et les périodes", "2027-02-13", "2027-02-28", "Congés", "team_field"),
  send("supprimer une période", "DELETE", `${HOLIDAYS}/CongesTouss111`),
  send("supprimer une période inconnue", "DELETE", `${HOLIDAYS}/CongesinConnu1`),
  send("l'élève ne supprime pas de période", "DELETE", `${HOLIDAYS}/CongesTouss111`, undefined, "student"),

  createDrena("créer une DRENA", "  Korhogo   1 "),
  createDrena("créer une DRENA accentuée", "San-Pédro"),
  createDrena("nom de DRENA pris", "abidjan 1"),
  createDrena("nom de DRENA au même slug", "Bouake-1"),
  createDrena("DRENA sans nom", "   "),
  createDrena("DRENA sans lettre latine", "???"),
  createDrena("nom de DRENA de 81 caractères", "k".repeat(81)),
  send("DRENA sans aucun champ", "POST", "/teams/drenas", {}),
  createDrena("nom de DRENA de 80 caractères", "k".repeat(80)),
  createDrena("nom de DRENA pris, avec un accent", "Àbidjan 1"),
  createDrena("nom de DRENA avec des balises", "<b>Korhogo</b> 1"),
  send("nom de DRENA en liste", "POST", "/teams/drenas", { "drena[name][]": "Korhogo 1" }),
  send("code de DRENA forgé", "POST", "/teams/drenas", { "drena[name]": "Korhogo 1", "drena[slug]": "drena-forgee" }),
  renameDrena("renommer avec un nom de 81 caractères", "k".repeat(81)),
  renameDrena("changer la casse du nom", "ABIDJAN 1"),
  createDrena("le terrain crée une DRENA", "Korhogo 1", "team_field"),
  createDrena("le contenu crée une DRENA", "Korhogo 1", "team_content"),
  createDrena("l'enseignant ne crée pas de DRENA", "Korhogo 1", "teacher"),
  createDrena("le visiteur ne crée pas de DRENA", "Korhogo 1", "visitor"),
  renameDrena("renommer une DRENA", "Abidjan 5"),
  renameDrena("renommer sans rien changer", "Abidjan 1"),
  renameDrena("renommer avec un nom pris", "Bouaké 1"),
  renameDrena("renommer sans nom", ""),
  renameDrena("renommer sans lettre latine", "???"),
  renameDrena("renommer une DRENA inconnue", "Abidjan 5", "Drenainconnue1"),
  renameDrena("le contenu renomme une DRENA", "Abidjan 5", ABIDJAN, "team_content"),
  renameDrena("la direction ne renomme pas une DRENA", "Abidjan 5", ABIDJAN, "school_head"),
  send("supprimer une DRENA qui a des établissements", "DELETE", `/teams/drenas/${ABIDJAN}`),
  send("supprimer une DRENA inconnue", "DELETE", "/teams/drenas/Drenainconnue1"),
  send("le contenu supprime une DRENA", "DELETE", `/teams/drenas/${ABIDJAN}`, undefined, "team_content"),
  send("l'élève ne supprime pas de DRENA", "DELETE", `/teams/drenas/${ABIDJAN}`, undefined, "student"),

  generate("générer les classes"),
  generate("le terrain génère les classes", "team_field"),
  generate("le contenu génère les classes", "team_content"),
  generate("l'enseignant ne génère pas les classes", "teacher"),

  regenerate("codes d'une DRENA", "school_codes", { drena: "drena-abidjan-1" }),
  regenerate("codes d'une DRENA et d'un statut", "school_codes", { drena: "drena-abidjan-1", status: "active" }),
  regenerate("codes d'un seul établissement", "school_codes", { school: "EcoPaLmiers111" }),
  regenerate("liens d'un établissement", "classroom_links", { school: "EcoPaLmiers111" }, { current_year_only: "1" }),
  regenerate("liens d'un établissement, toutes les années", "classroom_links", { school: "EcoPaLmiers111" }, { current_year_only: "0" }),
  regenerate("liens d'une DRENA", "classroom_links", { drena: "drena-abidjan-1" }, { current_year_only: "1" }),
  regenerate("codes de tous les établissements, bon nombre", "school_codes", {}, { typed_count: "4" }),
  regenerate("codes de tous les établissements, bon nombre espacé", "school_codes", {}, { typed_count: " 4 " }),
  regenerate("codes de tous les établissements, mauvais nombre", "school_codes", {}, { typed_count: "3" }),
  regenerate("codes de tous les établissements, nombre absent", "school_codes", {}),
  regenerate("codes par statut, mauvais nombre", "school_codes", { status: "active", search: "Lycée" }, { typed_count: "12" }),
  regenerate("liens, mauvais nombre, toutes les années", "classroom_links", {}, { typed_count: "x", current_year_only: "0" }),
  regenerate("sélection vide", "school_codes", { search: "aucune école" }, { typed_count: "0" }),
  regenerate("DRENA inconnue", "school_codes", { drena: "drena-inconnue" }),
  regenerate("établissement inconnu", "classroom_links", { school: "EcoinConnu1111" }),
  regenerate("cible inconnue", "drenas", { drena: "drena-abidjan-1" }),
  send("régénération sans aucun champ", "POST", "/teams/schools/code-regenerations", {}),
  regenerate("nombre à virgule", "school_codes", {}, { typed_count: "4,0" }),
  regenerate("nombre avec un signe", "school_codes", {}, { typed_count: "+4" }),
  regenerate("nombre avec un zéro devant", "school_codes", {}, { typed_count: "04" }),
  regenerate("nombre suivi d'un mot", "school_codes", {}, { typed_count: "4 établissements" }),
  regenerate("nombre avec une espace insécable", "school_codes", {}, { typed_count: "\u00a04" }),
  regenerate("nombre en chiffres arabes", "school_codes", {}, { typed_count: "٤" }),
  regenerate("nombre trop grand", "school_codes", {}, { typed_count: "9".repeat(400) }),
  regenerate("nombre en liste", "school_codes", {}, { "typed_count][": "4" }),
  regenerate("filtre inconnu dans la sélection", "school_codes", { drena: "drena-abidjan-1", autre: "x" }),
  regenerate("valeurs hors liste dans la sélection", "school_codes", { status: "autre", school_type: "autre" }, { typed_count: "4" }),
  regenerate("DRENA vide dans la sélection", "school_codes", { drena: "" }, { typed_count: "3" }),
  regenerate("DRENA et établissement d'une autre", "school_codes", { drena: "drena-bouake-1", school: "EcoPaLmiers111" }),
  regenerate("liens, « année en cours » illisible", "classroom_links", { school: "EcoPaLmiers111" }, { current_year_only: "peut-être" }),
  regenerate("liens, « année en cours » absente", "classroom_links", { school: "EcoPaLmiers111" }),
  send("sélection qui n'est pas un objet", "POST", "/teams/schools/code-regenerations", {
    "code_regeneration[target]": "school_codes",
    "code_regeneration[selection]": "EcoPaLmiers111",
    "code_regeneration[typed_count]": "3",
  }),
  send("cible en liste", "POST", "/teams/schools/code-regenerations", { "code_regeneration[target][]": "school_codes" }),
  regenerate("le contenu ne régénère pas", "school_codes", { drena: "drena-abidjan-1" }, {}, "team_content"),
  regenerate("le terrain ne régénère pas", "school_codes", { drena: "drena-abidjan-1" }, {}, "team_field"),
  regenerate("la direction ne régénère pas", "school_codes", { drena: "drena-abidjan-1" }, {}, "school_head"),
  regenerate("l'enseignant ne régénère pas", "school_codes", { drena: "drena-abidjan-1" }, {}, "teacher"),
] satisfies readonly Action[]

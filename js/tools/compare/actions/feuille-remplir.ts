import type { Action } from "../lib/compare.ts"

type Answer = { response_text: string } | { display_order: string[] } | { blanks: Record<string, string> }
type Extra = { return_to?: string; sheet?: string; assignment_public_id?: string }

/** La même feuille remplie des deux côtés : Rails nomme une question par son id interne (`first` : celui de la première), Node par son numéro. */
function check(
  name: string,
  exercise: string,
  first: number,
  answers: Answer[],
  extra: Extra = {},
  role: Action["role"] = "student",
): Action {
  const form: Record<string, string | string[]> = { ...extra }
  for (const [index, answer] of answers.entries()) {
    const field = `copy[answers][${first + index}]`
    if ("response_text" in answer) form[`${field}[response_text]`] = answer.response_text
    else if ("blanks" in answer) for (const [blank, value] of Object.entries(answer.blanks)) form[`${field}[blanks][${blank}]`] = value
    else form[`${field}[display_order][]`] = answer.display_order
  }
  const numbered = Object.fromEntries(answers.map((answer, index) => [String(index + 1), answer]))
  return { name, role, method: "POST", path: `/exercises/${exercise}/sheet_check`, form, json: { copy: { answers: numbered }, ...extra } }
}

const text = (value: string): Answer => ({ response_text: value })
const picked = (...ranks: number[]): Answer => ({ display_order: ranks.map(String) })
const cells = (...values: string[]): Answer => ({ blanks: Object.fromEntries(values.map((value, index) => [String(index), value])) })
const thales = [picked(0), picked(0), picked(0), picked(1), picked(0)]
const weight = [picked(3, 1, 0, 2), picked(0), picked(2), picked(0, 1), text("3"), picked(3)]
const mass = [picked(0), picked(0), text("3,4"), text("4500"), text("2"), picked(1)]
const force = [picked(0, 1, 2), text("4"), text("échelle"), picked(0), picked(1), text("1,2")]
const cell = [picked(0), picked(0), picked(0, 1), picked(0, 1, 2)]

export default [
  check("vérifier : 4 justes sur 5", "ThaX4z11111111", 112, thales, { sheet: "sujet-1" }),
  check("vérifier : une ancre qui n'est pas une feuille", "ThaX4z11111111", 112, thales, { sheet: "//ailleurs.test" }),
  check("vérifier : un retour inconnu", "ThaX4z11111111", 112, thales, { return_to: "https://ailleurs.test" }),
  check(
    "vérifier : l'ancre d'une notion",
    "PoidsX3z111111",
    60,
    [text("30"), text("5"), text("9"), picked(1), picked(0), text("50"), picked(0)],
    {
      sheet: "notion-masse-et-poids-d-un-corps-la-relation-entre-poids-et-masse",
    },
  ),
  check("vérifier : relier, dans l'ordre de la feuille", "PoidsX2z111111", 54, weight),
  check("vérifier : trois choix, texte et nombre", "PoidsX6z111111", 79, force),
  check("vérifier : ranger, avec une copie déjà ouverte", "PoidsX5z111111", 73, [
    text("8,5"),
    text("250"),
    text("4.5"),
    picked(1),
    picked(2, 0, 3, 1),
    picked(0),
  ]),
  check(
    "vérifier : réponse rédigée et cahier",
    "CeX3z111111111",
    196,
    [picked(1, 0, 2, 3), picked(0, 1, 2), text("Il garde l'information."), picked()],
    {},
    "student_tle",
  ),
  check(
    "vérifier : textes à trous",
    "CeX2z111111111",
    191,
    [text("noyau"), text("46"), cells("8", "9"), cells("noyau", "membrane"), cells("", "")],
    {},
    "student_tle",
  ),
  // Rails lit les rangs d'une liste à plusieurs trous dans l'ordre de la copie, pas dans celui de la feuille : la bonne réponse est refusée.
  check(
    "refus : une liste à plusieurs trous",
    "CeX2z111111111",
    191,
    [text("noyau"), text("46"), cells("8", "9"), cells("noyau", "membrane"), cells("0", "3")],
    {},
    "student_tle",
  ),
  check(
    "vérifier : des cases laissées vides",
    "CeX2z111111111",
    191,
    [text(""), text(""), cells("", "9"), cells("", ""), cells("", "")],
    {},
    "student_tle",
  ),
  check(
    "refus : une case de trop",
    "CeX2z111111111",
    191,
    [text("noyau"), text("46"), cells("8", "9", "10"), cells("noyau", "membrane"), cells("0", "3")],
    {},
    "student_tle",
  ),
  check("vérifier : un devoir déjà rendu, comme entraînement", "ThaX1z11111111", 97, thales),
  check("vérifier : une copie vide", "ThaX4z11111111", 112, []),
  check("rendre à l'enseignant", "ThaX7z11111111", 127, thales, { return_to: "class", assignment_public_id: "DevLot11111111" }),
  check("rendre à l'enseignant, avec l'ancre", "ThaX8z11111111", 132, thales, {
    return_to: "class",
    sheet: "sujet-6",
    assignment_public_id: "DevLot21111111",
  }),
  check(
    "rendre : la première copie d'un devoir",
    "ThaX2z11111111",
    102,
    thales,
    { return_to: "class", assignment_public_id: "DevCours111111" },
    "student_new",
  ),

  check("refus : un devoir à rendre se rend depuis Ma classe", "ThaX7z11111111", 127, thales),
  check("refus : un devoir déjà rendu", "ThaX1z11111111", 97, thales, { return_to: "class", assignment_public_id: "DevPasse111111" }),
  check("refus : un devoir retiré", "PoidsX2z111111", 54, weight, { return_to: "class", assignment_public_id: "DevArch1111111" }),
  check("refus : le devoir d'une autre classe", "ThaX1z11111111", 97, thales, { assignment_public_id: "DevTrois211111" }),
  check("refus : le devoir d'un autre exercice", "ThaX4z11111111", 112, thales, { assignment_public_id: "DevLot11111111" }),
  check("refus : un devoir inconnu", "ThaX4z11111111", 112, thales, { assignment_public_id: "DevInconnu1111" }),
  check("refus : un nombre attendu", "PoidsX6z111111", 79, [
    picked(0, 1, 2),
    text("quatre"),
    text("échelle"),
    picked(0),
    picked(1),
    text("1,2"),
  ]),
  check("refus : un choix coché à moitié", "PoidsX2z111111", 54, [
    picked(0, 1, 2, 3),
    picked(0),
    picked(2),
    picked(0),
    text("3"),
    picked(3),
  ]),
  check("refus : deux questions fautives", "PoidsX6z111111", 79, [
    picked(0),
    text("quatre"),
    text("échelle"),
    picked(0),
    picked(1),
    text("1,2"),
  ]),
  check("refus : une proposition qui n'existe pas", "ThaX4z11111111", 112, [picked(9)]),
  check("refus : un enseignant", "ThaX5z11111111", 117, thales, {}, "teacher"),
  check("refus : un exercice en brouillon", "CeX4z111111111", 200, [picked(0), picked(0)], {}, "student_tle"),
  check("refus : un exercice retiré", "CeX5z111111111", 202, [picked(0), picked(0)], {}, "student_tle"),
  check("refus : hors du niveau de l'élève", "CeX1z111111111", 187, cell),
  check("refus : un exercice inconnu", "ThaXinconnu111", 1, [picked(0)]),
  check("élève sans classe", "PoidsX1z111111", 48, mass, {}, "student_no_class"),
  check("visiteur", "ThaX4z11111111", 112, thales, {}, "visitor"),
  check("refus : un texte trop long", "PoidsX6z111111", 79, [picked(0, 1, 2), text("4"), text("é".repeat(5001)), ...force.slice(3)]),
  check("refus : un nombre d'espaces", "PoidsX6z111111", 79, [picked(0, 1, 2), text("   "), ...force.slice(2)]),
  check("vérifier : le caractère nul", "PoidsX6z111111", 79, [picked(0, 1, 2), text("4"), text("éch\u0000elle"), ...force.slice(3)]),
  check("vérifier : une proposition cochée deux fois", "PoidsX6z111111", 79, [picked(0, 0, 1, 2), ...force.slice(1)]),
  check("refus : un rang négatif ou un mot", "ThaX4z11111111", 112, [{ display_order: ["-1", "un"] }]),
  check("vérifier : un numéro de devoir vide", "ThaX4z11111111", 112, thales, { assignment_public_id: " " }),
  check("vérifier : une feuille suivie d'un retour à la ligne", "ThaX4z11111111", 112, thales, { sheet: "sujet-1\n" }),
  check("vérifier : l'ancre en majuscules", "ThaX4z11111111", 112, thales, { sheet: "SUJET-1" }),
  check("vérifier : un texte là où un choix est attendu", "ThaX4z11111111", 112, [text("0"), ...thales.slice(1)]),
  check("vérifier : une seule réponse sur cinq", "ThaX4z11111111", 112, [picked(0)]),
  check("refus : la direction", "ThaX4z11111111", 112, thales, {}, "school_head"),
  check("refus : l'équipe", "ThaX4z11111111", 112, thales, {}, "team_admin"),
  // Rails : un paramètre d'un autre type ne vaut rien ; Node : pareil, sans panne.
  {
    name: "refus : une copie qui n'est pas un formulaire",
    role: "student",
    method: "POST",
    path: "/exercises/ThaX4z11111111/sheet_check",
    form: { copy: "texte" },
    json: { copy: "texte" },
  },
  {
    name: "refus : des réponses en liste",
    role: "student",
    method: "POST",
    path: "/exercises/ThaX4z11111111/sheet_check",
    form: { "copy[answers][]": ["0", "1"] },
    json: { copy: { answers: ["0", "1"] } },
  },
  {
    name: "vérifier : une feuille et un devoir en liste",
    role: "student",
    method: "POST",
    path: "/exercises/ThaX4z11111111/sheet_check",
    form: { "copy[answers][112][display_order][]": ["0"], "sheet[]": ["sujet-1"], "assignment_public_id[]": ["DevTrois211111"] },
    json: { copy: { answers: { 1: { display_order: ["0"] } } }, sheet: ["sujet-1"], assignment_public_id: ["DevTrois211111"] },
  },
] satisfies readonly Action[]

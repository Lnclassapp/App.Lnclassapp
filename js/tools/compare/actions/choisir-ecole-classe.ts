import type { Action } from "../lib/compare.ts"

type Fields = Readonly<Record<string, string>>
const scoped = (scope: string, fields: Fields) =>
  Object.fromEntries(Object.entries(fields).map(([name, value]) => [`${scope}[${name}]`, value]))

const CASCADE = {
  drena_public_id: "Drena111111111",
  school_public_id: "EcoPaLmiers111",
  level_slug: "3eme",
  classroom_public_id: "C3e21111111111",
}
const ELSEWHERE = {
  drena_public_id: "Drena211111111",
  school_public_id: "EcoFLamboya111",
  level_slug: "3eme",
  classroom_public_id: "C3eA1111111111",
}
// Une place, une élève : la classe est pleine.
const FULL = { ...CASCADE, classroom_public_id: "C3ePLeine11111" }
const NONE = { drena_public_id: "", school_public_id: "", level_slug: "", classroom_public_id: "" }

const choose = (name: string, fields: Fields, role: Action["role"] = "student_no_class") => ({
  name,
  role,
  method: "POST" as const,
  path: "/students/classroom",
  form: scoped("student_classroom_choice", fields),
})
const change = (name: string, fields: Fields, role: Action["role"] = "student") => ({
  name,
  role,
  method: "POST" as const,
  path: "/students/classroom/change",
  form: "link_token" in fields ? fields : scoped("student_classroom_change", fields),
})

export default [
  choose("par la cascade", CASCADE),
  choose("une classe pleine", FULL),
  choose("une classe pleine, par son code", { join_code: "a7dy4c" }),
  choose("après une classe archivée", { ...CASCADE, classroom_public_id: "C3e11111111111" }, "student_archived"),
  choose("la classe dont elle a été retirée", CASCADE, "student_archived"),
  choose("la classe dont elle a été retirée, par le code", { join_code: "c9de7c" }, "student_archived"),
  choose("après une classe archivée, un autre établissement", ELSEWHERE, "student_archived"),
  choose("par un code en majuscules, avec une espace", { join_code: "C9D E7C" }),
  choose("le code l'emporte sur la cascade", { ...CASCADE, join_code: "79e36e" }),
  choose("aucun choix", NONE),
  choose("l'établissement seul", { ...NONE, school_public_id: "EcoPaLmiers111" }),
  choose("sans classe", { ...CASCADE, classroom_public_id: "" }),
  choose("une classe archivée", { ...CASCADE, classroom_public_id: "C3e9Arch111111" }),
  choose("une classe d'un autre niveau", { ...CASCADE, classroom_public_id: "C5e11111111111" }),
  choose("une classe d'un autre établissement", { ...CASCADE, classroom_public_id: "C3eA1111111111" }),
  choose("un établissement fermé", {
    ...NONE,
    school_public_id: "EcoPort1111111",
    level_slug: "tle",
    classroom_public_id: "CPortD11111111",
  }),
  choose("un jeton de lien envoyé ici", { link_token: "65b536665ec5" }),
  choose("un code trop long", { join_code: "c9de7c".repeat(50) }),
  choose("des identifiants forgés", { ...CASCADE, school_public_id: "' OR 1=1 --", level_slug: "../3eme", classroom_public_id: "1" }),
  choose("une DRENA qui n'est pas celle de l'établissement", { ...CASCADE, drena_public_id: "Drena211111111" }),
  choose("un code inconnu", { join_code: "zzz999" }),
  choose("un code mal formé", { join_code: "c9" }),
  choose("le code d'une classe archivée", { join_code: "94526e" }),
  choose("déjà dans une classe", CASCADE, "student"),
  choose("un enseignant", CASCADE, "teacher"),
  choose("un administrateur", CASCADE, "team_admin"),
  choose("un compte de l'équipe avant son second facteur", CASCADE, "team_unverified"),
  choose("un visiteur", CASCADE, "visitor"),
  choose("déjà dans une classe, par un code", { join_code: "79e36e" }, "student"),
  choose("après une classe archivée, par le code de cette classe", { join_code: "94526e" }, "student_archived"),
  choose("rien que des champs inconnus", { user_id: "1" }),

  change("vers une autre classe", CASCADE),
  change("vers un autre établissement", ELSEWHERE),
  change("vers une classe pleine", FULL),
  change("vers une classe pleine, par son lien", { link_token: "08c291613d70" }),
  change("la classe dont elle a été retirée", CASCADE, "student_archived"),
  change("la classe dont elle a été retirée, par le lien", { link_token: "65b536665ec5" }, "student_archived"),
  change("par un lien", { link_token: "65b536665ec5" }),
  change("un lien vers un autre établissement", { link_token: "6d3e285331e1" }),
  {
    ...change("un lien et une classe choisie", CASCADE),
    form: { ...scoped("student_classroom_change", CASCADE), link_token: "6d3e285331e1" },
    json: { ...CASCADE, link_token: "6d3e285331e1" },
  },
  change("un code envoyé ici", { join_code: "c9de7c" }),
  change("un lien vide", { link_token: "" }),
  change("rien que des champs inconnus", { user_id: "1" }),
  change("un administrateur", CASCADE, "team_admin"),
  change("un lien trop long", { link_token: "a".repeat(500) }),
  change("des identifiants forgés", { ...CASCADE, school_public_id: "' OR 1=1 --", level_slug: "../3eme", classroom_public_id: "1" }),
  change("la même classe", { ...CASCADE, classroom_public_id: "C3e11111111111" }),
  change("la même classe, par son lien", { link_token: "506fbc77107f" }),
  change("aucun choix", NONE),
  change("sans classe", { ...CASCADE, classroom_public_id: "" }),
  change("une classe archivée", { ...CASCADE, classroom_public_id: "C3e9Arch111111" }),
  change("une classe d'un autre niveau", { ...CASCADE, classroom_public_id: "C5e11111111111" }),
  change("un lien mort", { link_token: "cccccccccccc" }),
  change("le lien d'une classe archivée", { link_token: "4be93a671f1e" }),
  change("le lien d'un établissement fermé", { link_token: "95279ef362d5" }),
  change(
    "une ancienne classe, qui rouvre",
    { drena_public_id: "Drena111111111", school_public_id: "EcoPaLmiers111", level_slug: "1ere", classroom_public_id: "C1eD1Passe1111" },
    "student_tle",
  ),
  change("sans classe à quitter", CASCADE, "student_no_class"),
  change("la classe quittée est archivée", { ...CASCADE, classroom_public_id: "C3e11111111111" }, "student_archived"),
  change("un enseignant", CASCADE, "teacher"),
] satisfies readonly Action[]

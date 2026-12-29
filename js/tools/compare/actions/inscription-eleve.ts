import type { Action } from "../lib/compare.ts"

type Fields = Readonly<Record<string, string>>
const scoped = (fields: Fields) =>
  Object.fromEntries(Object.entries(fields).map(([name, value]) => [`student_registration[${name}]`, value]))
const register = { role: "visitor", method: "POST", path: "/student-signup" } as const

const PERSON = { last_name: "KOUASSI", first_name: "Aya Marie", gender: "female", contact: "01 99 00 00 01" }
const PINS = { pin: "4821", pin_confirmation: "4821" }
const CASCADE = {
  drena_public_id: "Drena111111111",
  school_public_id: "EcoPaLmiers111",
  level_slug: "3eme",
  classroom_public_id: "C3e21111111111",
}
const COMPLETE = { ...PERSON, ...PINS, ...CASCADE }
const LINKED = { ...PERSON, ...PINS, link_token: "65b536665ec5" }
const CODED = { ...PERSON, ...PINS, join_code: "c9de7c" }
const send = (name: string, fields: Fields) => ({ ...register, name, form: scoped(fields) })

export default [
  send("par la cascade", COMPLETE),
  send("par la cascade, un garçon, le nom avec des espaces et des accents", {
    ...COMPLETE,
    last_name: "  N'Guessan   Koné ",
    first_name: "Éric-Noël",
    gender: "male",
    contact: "+225 0199000001",
  }),
  send("par la cascade, sans la DRENA", { ...COMPLETE, drena_public_id: "" }),
  send("un rôle ajouté à la main", { ...COMPLETE, role: "teacher" }),
  send("par un lien", LINKED),
  send("par le QR de la classe", { ...LINKED, arrival_source: "qr" }),
  send("par un lien, code de camarade inconnu", { ...LINKED, invite_code: "zzzzzz" }),
  send("par un lien, code d'un camarade", { ...LINKED, invite_code: "awatraar" }),
  send("par le QR, code d'un camarade en majuscules", { ...LINKED, arrival_source: "qr", invite_code: " AWATRAAR " }),
  send("une provenance et un code de camarade sans lien", { ...COMPLETE, arrival_source: "qr", invite_code: "awatraar" }),
  send("une provenance inventée", { ...LINKED, arrival_source: "facebook" }),
  send("le lien l'emporte sur la classe envoyée", { ...COMPLETE, link_token: "506fbc77107f" }),
  send("un lien mort retombe sur la classe choisie", { ...COMPLETE, link_token: "cccccccccccc" }),
  send("par un code", CODED),
  send("par un code en majuscules, avec une espace", { ...CODED, join_code: "C9D E7C" }),
  send("sans nom ni prénoms", { ...COMPLETE, last_name: "", first_name: " " }),
  send("un chiffre dans les prénoms", { ...COMPLETE, first_name: "Aya 2" }),
  send("un nom trop long", { ...COMPLETE, last_name: "K".repeat(300) }),
  send("sans sexe", { ...COMPLETE, gender: "" }),
  send("un sexe inconnu", { ...COMPLETE, gender: "autre" }),
  send("un numéro de 9 chiffres", { ...COMPLETE, contact: "019900000" }),
  send("sans numéro", { ...COMPLETE, contact: "" }),
  send("deux codes différents", { ...COMPLETE, pin_confirmation: "1357" }),
  send("un code de 2 chiffres", { ...COMPLETE, pin: "48", pin_confirmation: "48" }),
  send("sans code", { ...COMPLETE, pin: "", pin_confirmation: "" }),
  send("sans classe", { ...COMPLETE, classroom_public_id: "" }),
  send("sans aucun choix", { ...PERSON, ...PINS, drena_public_id: "", school_public_id: "", level_slug: "", classroom_public_id: "" }),
  send("l'établissement seul", { ...COMPLETE, level_slug: "", classroom_public_id: "" }),
  send("tout vide", Object.fromEntries(Object.keys(COMPLETE).map((name) => [name, ""]))),
  send("une classe archivée", { ...COMPLETE, classroom_public_id: "C3e9Arch111111" }),
  send("une classe d'un autre niveau", { ...COMPLETE, classroom_public_id: "C5e11111111111" }),
  send("une classe d'un autre établissement", { ...COMPLETE, classroom_public_id: "C3eA1111111111" }),
  send("une classe d'un établissement fermé", {
    ...COMPLETE,
    school_public_id: "EcoPort1111111",
    level_slug: "tle",
    classroom_public_id: "CPortD11111111",
  }),
  send("un numéro déjà pris", { ...COMPLETE, contact: "0100000001" }),
  send("le numéro d'un enseignant", { ...COMPLETE, contact: "0500000001" }),
  send("un numéro déjà pris, par un lien", { ...LINKED, contact: "0100000001", arrival_source: "qr" }),
  send("par un lien, sans prénoms", { ...LINKED, first_name: "" }),
  send("un lien mort, sans classe", { ...LINKED, link_token: "cccccccccccc" }),
  send("le lien d'une classe archivée", { ...LINKED, link_token: "4be93a671f1e" }),
  send("un lien juste et un code juste", { ...LINKED, join_code: "79e36e" }),
  send("un lien en majuscules, avec des espaces", { ...LINKED, link_token: " 65B536665EC5 " }),
  send("un lien trop long", { ...LINKED, link_token: "a".repeat(500) }),
  send("un code trop long", { ...CODED, join_code: "c9de7c".repeat(50) }),
  send("des identifiants forgés", { ...COMPLETE, school_public_id: "' OR 1=1 --", level_slug: "../3eme", classroom_public_id: "1" }),
  send("une DRENA qui n'est pas celle de l'établissement", { ...COMPLETE, drena_public_id: "Drena211111111" }),
  send("un numéro avec des lettres", { ...COMPLETE, contact: "01990000AB" }),
  send("un code de 5 chiffres", { ...COMPLETE, pin: "48210", pin_confirmation: "48210" }),
  send("un code avec des lettres", { ...COMPLETE, pin: "48a1", pin_confirmation: "48a1" }),
  send("un code sans confirmation", { ...COMPLETE, pin_confirmation: "" }),
  send("un code inconnu", { ...CODED, join_code: "zzz999" }),
  send("le code d'une classe archivée", { ...CODED, join_code: "94526e" }),
  send("un code juste, sans prénoms", { ...CODED, first_name: "" }),
  {
    ...register,
    name: "l'entrée a expiré",
    form: { entry_mode: "1", ...scoped(COMPLETE) },
    json: { entry_mode: "1", ...COMPLETE },
  },
  {
    ...register,
    name: "une recherche gardée après un refus",
    form: { school_q: "palmiers", ...scoped({ ...COMPLETE, gender: "" }) },
    json: { school_q: "palmiers", ...COMPLETE, gender: "" },
  },
  { ...send("connecté, sans classe", COMPLETE), role: "student_no_class" },
  { ...send("connecté, déjà dans une classe", COMPLETE), role: "student" },
  { ...send("un enseignant connecté", COMPLETE), role: "teacher" },

  { name: "l'élève sans classe entre par le lien", role: "student_no_class", method: "POST", path: "/c/65b536665ec5" },
  { name: "l'élève d'une classe archivée entre par le lien", role: "student_archived", method: "POST", path: "/c/506fbc77107f" },
  { name: "déjà dans une classe", role: "student", method: "POST", path: "/c/65b536665ec5" },
  { name: "déjà dans cette classe", role: "student", method: "POST", path: "/c/506fbc77107f" },
  { name: "le lien d'un établissement fermé", role: "student_no_class", method: "POST", path: "/c/95279ef362d5" },
  { name: "un ancien code", role: "student_no_class", method: "POST", path: "/c/c9de7c" },
  { name: "un visiteur envoie le lien", role: "visitor", method: "POST", path: "/c/65b536665ec5" },
  { name: "un enseignant envoie le lien", role: "teacher", method: "POST", path: "/c/65b536665ec5" },
] satisfies readonly Action[]

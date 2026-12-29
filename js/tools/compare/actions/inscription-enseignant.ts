import type { Action } from "../lib/compare.ts"

const signup = (name: string, changes: Readonly<Record<string, string>>): Action => ({
  name,
  role: "visitor",
  method: "POST",
  path: "/teacher-signup",
  form: Object.fromEntries(
    Object.entries({
      last_name: "KOUASSI",
      first_name: "Aya Marie",
      gender: "female",
      contact: "05 01 02 03 04",
      pin: "4821",
      school_public_id: "EcoPaLmiers111",
      material_slug: "mathematiques",
      ...changes,
    }).map(([field, value]) => [`teacher_registration[${field}]`, value]),
  ),
})
const add = { role: "teacher", method: "POST", path: "/teachers/schools" } as const
const switchTo = { method: "PATCH", path: "/teachers/current-school" } as const
const leave = { method: "DELETE" } as const
const vouch = { method: "POST", path: "/teachers/join-requests/DemandeEco1111/vouch" } as const
const join = { role: "teacher", method: "POST" } as const
const pending = { method: "POST", path: "/account/pending/school" } as const

export default [
  signup("s'inscrire, établissement cherché", {}),
  signup("matière absente", { material_slug: "" }),
  signup("s'inscrire par le lien d'un collègue", { school_public_id: "", invite_token: "fb9f812d5426" }),
  signup("s'inscrire par un parrain", { invite_token: "2c080a1d2398" }),
  signup("s'inscrire par le lien de la direction", { school_public_id: "", invite_token: "93fd5354b64d" }),
  signup("s'inscrire par le lien de l'équipe", { school_public_id: "", invite_token: "60eebcce2406" }),
  signup("lien inconnu", { school_public_id: "", invite_token: "cccccccccccc" }),
  signup("lien mal formé, établissement choisi", { invite_token: "not-a-token" }),
  signup("lien d'un établissement inactif", { school_public_id: "", invite_token: "0a434fc44d2e" }),
  signup("parrain sans établissement", { school_public_id: "", invite_token: "2c080a1d2398" }),
  signup("lien valide, PIN court", { school_public_id: "", invite_token: "60eebcce2406", pin: "12" }),
  signup("nom absent", { last_name: "" }),
  signup("prénom absent", { first_name: "" }),
  signup("nom refusé", { last_name: "K0UASSI <b>" }),
  signup("nom trop long", { last_name: "K".repeat(120) }),
  signup("genre absent", { gender: "" }),
  signup("numéro refusé", { contact: "0501" }),
  signup("numéro absent", { contact: "" }),
  signup("PIN absent", { pin: "" }),
  signup("PIN 0000 accepté", { pin: "0000" }),
  signup("matière inconnue", { material_slug: "alchimie" }),
  signup("sans établissement", { school_public_id: "" }),
  signup("établissement brouillon", { school_public_id: "EcoLagune11111" }),
  signup("établissement inactif", { school_public_id: "EcoPort1111111" }),
  signup("établissement inconnu", { school_public_id: "EcoInconnu1111" }),
  signup("numéro d'un enseignant", { contact: "0500000001" }),
  signup("numéro d'un élève", { contact: "0100000001" }),
  { ...signup("déjà connecté", {}), role: "teacher" },

  { ...add, name: "rejoindre un deuxième établissement", form: { "school_join[school_public_id]": "EcoFLamboya111" } },
  { ...add, name: "établissement déjà rejoint", form: { "school_join[school_public_id]": "EcoPaLmiers111" } },
  { ...add, name: "établissement brouillon", form: { "school_join[school_public_id]": "EcoLagune11111" } },
  { ...add, name: "établissement inactif", form: { "school_join[school_public_id]": "EcoPort1111111" } },
  { ...add, name: "établissement inconnu", form: { "school_join[school_public_id]": "EcoInconnu1111" } },
  { ...add, name: "demande encore en attente", role: "teacher_pending", form: { "school_join[school_public_id]": "EcoFLamboya111" } },

  { ...leave, name: "quitter l'établissement ouvert", role: "teacher_two_schools", path: "/teachers/schools/EcoPaLmiers111" },
  { ...leave, name: "quitter l'autre établissement", role: "teacher_two_schools", path: "/teachers/schools/EcoFLamboya111" },
  { ...leave, name: "quitter son seul établissement", role: "teacher", path: "/teachers/schools/EcoPaLmiers111" },
  { ...leave, name: "quitter un établissement non rejoint", role: "teacher", path: "/teachers/schools/EcoFLamboya111" },
  { ...leave, name: "quitter un établissement inconnu", role: "teacher", path: "/teachers/schools/EcoInconnu1111" },

  { ...switchTo, name: "changer d'établissement", role: "teacher_two_schools", form: { school_public_id: "EcoFLamboya111" } },
  { ...switchTo, name: "garder l'établissement ouvert", role: "teacher_two_schools", form: { school_public_id: "EcoPaLmiers111" } },
  { ...switchTo, name: "établissement d'un autre", role: "teacher", form: { school_public_id: "EcoFLamboya111" } },
  { ...switchTo, name: "établissement inconnu", role: "teacher", form: { school_public_id: "EcoInconnu1111" } },

  { ...vouch, name: "se porter garant", role: "teacher" },
  { ...vouch, name: "se porter garant, deux établissements", role: "teacher_two_schools" },
  { ...vouch, name: "sa propre demande", role: "teacher_pending" },
  { name: "demande inconnue", role: "teacher", method: "POST", path: "/teachers/join-requests/DemandeInc1111/vouch" },
  { name: "demande déjà refusée", role: "teacher", method: "POST", path: "/teachers/join-requests/YLrnFE6shw5t94/vouch" },

  { ...join, name: "rejoindre par un collègue", path: "/teachers/schools/join/b3beb2adbdd0" },
  { ...join, name: "rejoindre par la direction", path: "/teachers/schools/join/c6ab5bd0af20" },
  { ...join, name: "rejoindre par l'équipe", path: "/teachers/schools/join/4bafc36ce9b9" },
  { ...join, name: "lien de son établissement", path: "/teachers/schools/join/37cdce53320d" },
  { ...join, name: "lien de parrainage", path: "/teachers/schools/join/2c080a1d2398" },
  { ...join, name: "lien inconnu", path: "/teachers/schools/join/cccccccccccc" },
  { ...join, name: "lien d'un établissement inactif", path: "/teachers/schools/join/0a434fc44d2e" },
  { ...join, name: "lien d'un établissement brouillon", path: "/teachers/schools/join/03bc11d4bd63" },
  { ...join, name: "compte en attente", role: "teacher_pending", path: "/teachers/schools/join/60eebcce2406" },

  { ...pending, name: "déjà rattaché", role: "teacher", form: { "school_join[school_public_id]": "EcoFLamboya111" } },
  { ...pending, name: "demande déjà envoyée", role: "teacher_pending", form: { "school_join[school_public_id]": "EcoFLamboya111" } },
] satisfies readonly Action[]

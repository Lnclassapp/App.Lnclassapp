import type { Action } from "../lib/compare.ts"

const PIN = "2468"
const name = { method: "PATCH", path: "/profile/name" } as const
const contact = { method: "PATCH", path: "/profile/contact" } as const
const pin = { method: "PATCH", path: "/profile/pin" } as const
const materials = { role: "teacher", method: "PATCH", path: "/profile/materials" } as const
const names = (last: string, first: string) => ({ "profile_name[last_name]": last, "profile_name[first_name]": first })
const contacts = (current: string, value: string, confirmation = value) => ({
  "contact_change[current_pin]": current,
  "contact_change[contact]": value,
  "contact_change[contact_confirmation]": confirmation,
})
const pins = (current: string, value: string, confirmation = value) => ({
  "pin_change[current_pin]": current,
  "pin_change[pin]": value,
  "pin_change[pin_confirmation]": confirmation,
})
const slugs = (...values: string[]) => ({ "profile_materials[material_slugs][]": ["", ...values] })

// La photo se prouve par ses tests d'API : le comparateur ne remet pas les fichiers en place.
export default [
  { ...name, name: "nouveau nom", role: "student", form: names("  Koné ", "Awa  Marie") },
  { ...name, name: "nouveau nom, équipe", role: "team_admin", form: names("Kouassi", "Ayaba") },
  { ...name, name: "nouveau nom, direction", role: "school_head", form: names("Yao", "Pierre") },
  { ...name, name: "champs vides", role: "student", form: names("", "") },
  { ...name, name: "caractères refusés", role: "teacher", form: names("K0ffi", "<b>") },
  { ...name, name: "trop longs", role: "teacher", form: names("a".repeat(51), "b".repeat(81)) },
  { ...name, name: "non connecté", role: "visitor", form: names("Koné", "Awa") },
  { ...contact, name: "nouveau numéro", role: "student", form: contacts(PIN, "01 99 99 99 99", "0199999999") },
  { ...contact, name: "nouveau numéro, équipe", role: "team_field", form: contacts(PIN, "0799999999") },
  { ...contact, name: "mauvais PIN", role: "student", form: contacts("1111", "0199999999") },
  { ...contact, name: "numéro pris", role: "teacher", form: contacts(PIN, "0100000001") },
  { ...contact, name: "numéro actuel", role: "teacher", form: contacts(PIN, "0500000001") },
  { ...contact, name: "confirmation différente", role: "teacher", form: contacts(PIN, "0599999999", "0599999998") },
  { ...contact, name: "numéro mal écrit", role: "teacher", form: contacts(PIN, "12") },
  { ...contact, name: "champs vides", role: "teacher", form: contacts("", "") },
  { ...pin, name: "nouveau PIN", role: "student", form: pins(PIN, "1357") },
  { ...pin, name: "nouveau PIN, enseignant", role: "teacher", form: pins(PIN, "1357") },
  { ...pin, name: "mauvais PIN actuel", role: "student", form: pins("1111", "1357") },
  { ...pin, name: "confirmation différente", role: "student", form: pins(PIN, "1357", "1358") },
  { ...pin, name: "PIN mal écrit", role: "student", form: pins(PIN, "12a") },
  { ...pin, name: "même PIN", role: "student", form: pins(PIN, PIN) },
  { ...pin, name: "champs vides", role: "student", form: pins("", "") },
  { ...materials, name: "deux autres matières", form: slugs("svt", "francais") },
  { ...materials, name: "mêmes matières", form: slugs("mathematiques", "physique-chimie") },
  { ...materials, name: "retirer une matière", form: { ...slugs("mathematiques"), "profile_materials[screen]": "removal" } },
  {
    ...materials,
    name: "retirer la dernière matière",
    role: "teacher_no_days",
    form: { ...slugs(), "profile_materials[screen]": "removal" },
  },
  { ...materials, name: "aucune matière", form: slugs() },
  { ...materials, name: "quatre matières", form: slugs("mathematiques", "physique-chimie", "svt", "francais") },
  { ...materials, name: "matière inconnue", form: slugs("mathematiques", "inconnue") },
  { ...materials, name: "matière mal écrite", form: slugs("Maths !") },
  { ...materials, name: "formulaire forgé", form: { profile_materials: "forged" } },
  { ...materials, name: "élève", role: "student", form: slugs("svt") },
  { ...materials, name: "direction", role: "school_head", form: slugs("svt") },
  { ...materials, name: "équipe", role: "team_admin", form: slugs("svt") },
] satisfies readonly Action[]

import type { Action } from "../lib/compare.ts"

const teaching = (classroom: string) => `/teachers/classrooms/${classroom}/teaching`
const declare = { role: "teacher", method: "POST" } as const
const withdraw = { role: "teacher", method: "DELETE" } as const
const share = { role: "teacher", method: "POST", path: "/teachers/invite/shares" } as const
const onboard = { method: "POST", path: "/teachers/onboarding" } as const
export default [
  { ...declare, name: "ajouter une classe", path: teaching("C5e11111111111") },
  { ...declare, name: "ajouter une classe déjà à soi", path: teaching("C3e11111111111") },
  { ...declare, name: "ajouter une classe archivée", path: teaching("C3e9Arch111111") },
  { ...declare, name: "ajouter une classe inconnue", path: teaching("inconnue") },
  { ...declare, name: "ajouter sa première classe", role: "teacher_new", path: teaching("C3e11111111111") },
  { ...withdraw, name: "quitter une classe", path: teaching("C3e21111111111") },
  { ...withdraw, name: "quitter une classe où l'on n'enseigne pas", path: teaching("C5e11111111111") },
  { ...withdraw, name: "quitter une classe archivée", path: teaching("C3e9Arch111111") },
  { ...onboard, name: "terminer l'accueil sans classe", role: "teacher_new" },
  { ...onboard, name: "terminer l'accueil déjà fait", role: "teacher" },
  { ...share, name: "partager sur WhatsApp", form: { channel: "whatsapp" } },
  { ...share, name: "copier l'invitation", form: { channel: "copy" } },
  { ...share, name: "partage d'une sorte inconnue", form: { channel: "pigeon" } },
  { ...share, name: "partage sans sorte", form: {} },
] satisfies readonly Action[]

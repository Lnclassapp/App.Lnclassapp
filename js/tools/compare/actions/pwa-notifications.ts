import type { Action } from "../lib/compare.ts"

const subscription = (endpoint: string) => ({ endpoint, "keys[p256dh]": "BPkey", "keys[auth]": "authkey" })
const FIREBASE = "https://fcm.googleapis.com/fcm/send/abc123"
const SUBSCRIPTIONS = { method: "POST", path: "/push_subscriptions" } as const
const PREFERENCE = { method: "PATCH", path: "/push_preference" } as const
const EVENTS = { method: "POST", path: "/analytics/browser-events" } as const
const HELP = { method: "POST", path: "/analytics/help-requests" } as const
const INTERESTS = { method: "POST", path: "/analytics/feature-interests" } as const
const PRESENCE = { method: "POST", path: "/analytics/presence" } as const

export default [
  { ...SUBSCRIPTIONS, name: "abonner ce téléphone", role: "student", form: { ...subscription(FIREBASE), user_id: "19", session_id: "0" } },
  { ...SUBSCRIPTIONS, name: "abonner un iPhone", role: "student_new", form: subscription("https://web.push.apple.com/abc") },
  { ...SUBSCRIPTIONS, name: "adresse hors des services d'envoi", role: "student", form: subscription("https://example.com/abc") },
  { ...SUBSCRIPTIONS, name: "l'adresse d'un autre élève, hors liste", role: "student", form: subscription("https://push.invalid/yann") },
  { ...SUBSCRIPTIONS, name: "enseignant refusé", role: "teacher", form: subscription(FIREBASE) },
  { ...SUBSCRIPTIONS, name: "direction refusée", role: "school_head", form: subscription(FIREBASE) },
  { ...SUBSCRIPTIONS, name: "équipe refusée", role: "team_admin", form: subscription(FIREBASE) },
  { ...SUBSCRIPTIONS, name: "visiteur", role: "visitor", form: subscription(FIREBASE) },

  { ...PREFERENCE, name: "couper", role: "student", form: { intent: "turn_off" } },
  { ...PREFERENCE, name: "réactiver", role: "student", form: { intent: "turn_on" } },
  { ...PREFERENCE, name: "plus tard", role: "student", form: { intent: "postpone" } },
  { ...PREFERENCE, name: "couper, sans abonnement", role: "student_tle", form: { intent: "turn_off" } },
  { ...PREFERENCE, name: "choix inconnu", role: "student", form: { intent: "autre" } },
  { ...PREFERENCE, name: "enseignant refusé", role: "teacher", form: { intent: "turn_off" } },

  { ...EVENTS, name: "application installée", role: "student", form: { name: "pwa_installed" } },
  {
    ...EVENTS,
    name: "application installée, enseignant",
    role: "teacher",
    form: { name: "pwa_installed", user_id: "18", role: "student" },
  },
  { ...EVENTS, name: "application installée, visiteur sans cookie d'origine", role: "visitor", form: { name: "pwa_installed" } },
  { ...EVENTS, name: "notification ouverte", role: "student", form: { name: "push_opened", delivery: "assignment_due:DevPasse" } },
  { ...EVENTS, name: "notification d'un autre", role: "student_new", form: { name: "push_opened", delivery: "assignment_due:DevPasse" } },
  { ...EVENTS, name: "notification jamais livrée", role: "student_new", form: { name: "push_opened", delivery: "inactive:2026-12-10:1" } },
  {
    ...EVENTS,
    name: "notification ouverte, visiteur",
    role: "visitor",
    form: { name: "push_opened", delivery: "assignment_due:DevPasse" },
  },
  { ...EVENTS, name: "lien de classe copié", role: "teacher", form: { name: "class_link_shared", kind: "classroom" } },
  { ...EVENTS, name: "QR de la classe", role: "teacher", form: { name: "class_link_shared", kind: "classroom", channel: "qr" } },
  { ...EVENTS, name: "lien de l'école, direction", role: "school_head", form: { name: "class_link_shared", kind: "school" } },
  { ...EVENTS, name: "lien de l'école, enseignant", role: "teacher", form: { name: "class_link_shared", kind: "school" } },
  { ...EVENTS, name: "lien, canal inconnu", role: "teacher", form: { name: "class_link_shared", kind: "classroom", channel: "sms" } },
  { ...EVENTS, name: "lien, élève", role: "student", form: { name: "class_link_shared", kind: "classroom" } },
  { ...EVENTS, name: "nom inconnu", role: "student", form: { name: "exercise_completed" } },

  { ...HELP, name: "aide, élève", role: "student", form: { screen: "student_home" } },
  { ...HELP, name: "aide, enseignant", role: "teacher", form: { screen: "teacher_home", url: "https://example.com/" } },
  { ...HELP, name: "aide, direction", role: "school_head", form: { screen: "school_admin_home" } },
  { ...HELP, name: "aide, équipe", role: "team_admin", form: { screen: "team_home" } },
  { ...HELP, name: "aide, écran libre", role: "student", form: { screen: "Un texte libre" } },
  { ...HELP, name: "aide, visiteur", role: "visitor", form: { screen: "other" } },

  { ...INTERESTS, name: "porte, élève", role: "student", form: { feature: "littera" } },
  { ...INTERESTS, name: "porte, enseignant", role: "teacher", form: { feature: "composa" } },
  { ...INTERESTS, name: "porte, direction", role: "school_head", form: { feature: "homework_ci" } },
  { ...INTERESTS, name: "porte libre", role: "student", form: { feature: "Un texte libre" } },
  { ...INTERESTS, name: "porte, visiteur", role: "visitor", form: { feature: "littera" } },

  { ...PRESENCE, name: "présence, élève", role: "student_new" },
  { ...PRESENCE, name: "présence, direction", role: "school_deputy" },
] satisfies readonly Action[]

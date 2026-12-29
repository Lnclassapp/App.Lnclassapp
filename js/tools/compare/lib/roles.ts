import { cookieJar, csrfToken, ensureCsrfSecret, keyGenerator, newSession, SESSION_COOKIE, writeSession } from "@lnclass/rails-compat"
import { setting } from "./settings.ts"

/** Rôle → nom du compte dans la graine (jeton « ref-session-<nom> ») ; null : sans session. Le détail : seed/README.md. */
export const ROLES = {
  visitor: null,
  visitor_known_device: null,
  guest: null,
  student: "awa",
  student_new: "yann",
  student_no_class: "sans_classe",
  student_archived: "ancienne",
  student_tle: "aminata",
  teacher: "koffi",
  teacher_no_days: "mariam",
  teacher_two_schools: "serge",
  teacher_pending: "attente",
  teacher_new: "nouveau",
  school_head: "proviseur",
  school_deputy: "censeur",
  school_educator: "educateur",
  school_secretary: "secretaire",
  school_archived: "ancien_censeur",
  team_admin: "admin",
  team_content: "contenu",
  team_field: "terrain",
  team_unverified: "sans_code",
  team_challenged: "admin_sans_code_saisi",
} as const satisfies Record<string, string | null>
export type Role = keyof typeof ROLES
const isRole = (name: string): name is Role => Object.hasOwn(ROLES, name)
/** Un rôle mal écrit arrête tout : sauté en silence, il ferait croire que l'appel est vérifié. */
export function knownRole(name: string, where: string): Role {
  if (isRole(name)) return name
  throw new Error(`${where} : rôle inconnu « ${name} ». Rôles : ${Object.keys(ROLES).join(", ")}`)
}

const jar = cookieJar(keyGenerator(setting("SECRET_KEY_BASE")))

/** Les cookies du compte, signés comme Rails les signe : les mêmes ouvrent les deux applications, sans passer par le formulaire. */
export function cookiesOf(role: Role): { cookies: Record<string, string>; csrf: string } {
  const { session, secret } = ensureCsrfSecret(newSession())
  const account = ROLES[role]
  return {
    csrf: csrfToken(secret),
    cookies: {
      [SESSION_COOKIE]: writeSession(jar, session),
      ...(account && { session_token: jar.writeSigned("session_token", `ref-session-${account}`) }),
      ...(role === "visitor_known_device" && { device_token: jar.writeSigned("device_token", "ref-appareil") }),
      ...(role === "guest" && { study_room_guest: jar.writeEncrypted("study_room_guest", "invProf1111111") }),
    },
  }
}

export { jar }

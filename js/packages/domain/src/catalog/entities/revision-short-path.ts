import { charLength, strip } from "./ruby-text.ts"

export type ShortPathError = "blank" | "invalid" | "reserved"

const MAX = 40
// Pas de lookbehind (vieux Safari) : le dernier caractère est écrit à part.
const FORMAT = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9]))*$/
const AUTO = /^r(\d+)$/
/**
 * Premiers segments des routes de l'application, dossiers de public/, puis des chemins gardés pour Lnclass. Avant d'ajouter une route à un
 * nouveau premier segment, vérifier par une requête qu'aucune adresse courte ne l'utilise déjà, puis l'ajouter ici.
 */
const RESERVED: ReadonlySet<string> = new Set(
  `abonnement account accounts aide analytics announcements assignments blog c cable classroom-codes classrooms
   conditions-utilisation conditions-vente confidentialite courses design drenas ecole exercise_sessions exercises i identity
   images invitations join known_device_accounts login manifest matieres mission niveaux offline_copies profile
   push_preference push_subscriptions r rails recede_historical_location refresh_historical_location
   resume_historical_location salle-de-revision school-admin school-staff-signup schools service-worker session sessions student
   student-signup students teacher teacher-signup teachers teams up
   android assets
   admin api app apps aide-en-ligne contact fiches lnclass static www`.split(/\s+/),
)
const RESERVED_ROUTES = [...RESERVED].sort((a, b) => b.length - a.length).join("|")

/** Adresse courte d'une campagne de fiche (lnclass.com/r1) : un segment en minuscules, lettres ASCII, chiffres et tirets. */
export const RevisionShortPath = {
  MAX,
  FORMAT,
  AUTO,
  RESERVED,
  /** Exigence du segment de la route à la racine (segment entier) : jamais un chemin réservé, quelle que soit la casse. */
  ROUTE: new RegExp(`^(?!(?:${RESERVED_ROUTES})(?![A-Za-z0-9-]))[A-Za-z0-9-]{1,${MAX}}$`, "i"),

  /** « /Revision-Fractions » → « revision-fractions ». */
  normalize: (raw: string | null): string =>
    strip(raw ?? "")
      .replace(/^\//, "")
      .toLowerCase(),

  /** path normalisé → null (valable) ou le motif du refus. */
  error(path: string): ShortPathError | null {
    if (path === "") return "blank"
    if (charLength(path) > MAX || !FORMAT.test(path)) return "invalid"
    return RESERVED.has(path) ? "reserved" : null
  },

  /** La suite r1, r2… après le plus grand rN déjà pris. */
  nextAuto(taken: readonly string[]): string {
    let highest = 0n
    for (const path of taken) {
      const rank = BigInt(AUTO.exec(path)?.[1] ?? 0)
      if (rank > highest) highest = rank
    }
    return `r${highest + 1n}`
  },
}

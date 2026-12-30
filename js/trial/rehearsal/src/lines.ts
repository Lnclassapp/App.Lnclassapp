/** Le journal est public (dépôt public) : une ligne ne porte qu'un nom d'étape de cette liste, un verdict, une cause de cette liste et des nombres. */
export const STEPS = [
  "reseau-ferme",
  "sauvegarde",
  "rails-demarre",
  "lignes-avant",
  "cartes",
  "seconds-facteurs",
  "sessions",
  "codes-secrets",
  "pages-rails",
  "connexion-rails",
  "bascule-vers-node",
  "pages-node",
  "ecrit-node-lu-rails",
  "ecrit-rails-lu-node",
  "retour-a-rails",
  "pages-rails-retour",
  "seconde-bascule",
  "pages-node-retour",
  "lignes-apres",
  "taches-node",
  "fin",
] as const
export type Step = (typeof STEPS)[number]

export const CAUSES = [
  "ouvert",
  "absente",
  "ancienne",
  "memoire",
  "illisible",
  "restauration",
  "delai",
  "arret",
  "connexion",
  "sql",
  "droits",
  "schema",
  "statut",
  "session",
  "ecart",
  "compte",
  "cle",
  "forme",
  "autre",
] as const
export type Cause = (typeof CAUSES)[number]

/** Un échec dont la cause est déjà un mot de la liste. Rien d'autre n'en sort. */
export class RehearsalError extends Error {
  override readonly cause: Cause
  readonly numbers: Numbers
  constructor(cause: Cause, numbers: Numbers = {}) {
    super(cause)
    this.cause = cause
    this.numbers = numbers
  }
}

export const NAMES = [
  "secondes",
  "age_minutes",
  "taille_mo",
  "tables",
  "lignes",
  "tables_en_baisse",
  "total",
  "lisibles",
  "conformes",
  "vivantes",
  "eleves",
  "enseignants",
  "directions",
  "equipe",
  "statut",
  "etapes",
  "echecs",
] as const
export type Numbers = Partial<Record<(typeof NAMES)[number], number>>

/** Trop peu pour rester anonyme : le nombre exact n'est pas dit. Les durées et les bilans ne comptent personne. */
const COUNTS_PEOPLE: ReadonlySet<string> = new Set([
  "total",
  "lisibles",
  "conformes",
  "vivantes",
  "lignes",
  "eleves",
  "enseignants",
  "directions",
  "equipe",
])
const shown = (name: string, value: number): string => {
  if (!Number.isFinite(value) || value < 0 || value >= 1e8) return "?"
  if (COUNTS_PEOPLE.has(name) && value > 0 && value < 5) return "<5"
  return name === "secondes" ? value.toFixed(1) : String(Math.trunc(value))
}

export const line = (step: Step, ok: boolean, numbers: Numbers = {}, cause?: Cause): string => {
  const pairs = NAMES.flatMap((name) => (numbers[name] === undefined ? [] : [`${name}=${shown(name, numbers[name])}`]))
  return ["repetition", step, ok ? "OK" : "ECHEC", ...(cause ? [`cause=${cause}`] : []), ...pairs].join(" ")
}

const SQLSTATES: Record<string, Cause> = { "42501": "droits", "42P01": "schema", "42703": "schema" }
/** Une erreur de PostgreSQL ou de Node cite volontiers une donnée : on n'en garde qu'un mot de la liste. */
export const causeOf = (error: unknown): Cause => {
  if (error instanceof RehearsalError) return error.cause
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : ""
  if (SQLSTATES[code]) return SQLSTATES[code]
  if (/^(ECONN|EPIPE|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH)/.test(code)) return "connexion"
  if (code === "ETIMEDOUT") return "delai"
  return /^[0-9A-Z]{5}$/.test(code) ? "sql" : "autre"
}

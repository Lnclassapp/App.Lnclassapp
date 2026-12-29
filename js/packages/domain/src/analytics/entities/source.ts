import { strip } from "../../shared/natural-key.ts"

const KNOWN = ["facebook", "tiktok", "whatsapp", "ecole", "linkedin"] as const
const ALL = [...KNOWN, "direct", "unknown"] as const

export type Source = (typeof ALL)[number]

/** Liste fermée des sources d'arrivée (utm_source ou src) : sans paramètre « direct », tout autre libellé « unknown ». */
export const Source = {
  KNOWN,
  DIRECT: "direct",
  UNKNOWN: "unknown",
  ALL,

  normalize(raw: unknown): Source {
    if (raw === null || raw === undefined) return "direct"
    if (typeof raw !== "string") return "unknown"
    // Les espaces de String#strip, et eux seuls : une espace insécable n'est pas « sans paramètre ».
    const label = strip(raw).toLowerCase()
    if (label === "") return "direct"
    return KNOWN.find((known) => known === label) ?? "unknown"
  },
} as const

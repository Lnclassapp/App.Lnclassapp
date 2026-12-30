import { strip } from "../../shared/natural-key.ts"

const FORMAT = /^[0-9a-f]{12}$/

export const ReferralToken = {
  FORMAT,

  /** « 0A1B… » saisi ou recopié → « 0a1b… » ; toute autre forme → null, sans recherche. */
  normalize(raw: string | null | undefined): string | null {
    const token = strip(raw ?? "").toLowerCase()
    return FORMAT.test(token) ? token : null
  },
}

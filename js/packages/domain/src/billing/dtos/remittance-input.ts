import { Validated } from "../../identity/validation.ts"
import { type Clock, systemClock } from "../../shared/clock.ts"
import { isBlank, squish } from "../../shared/natural-key.ts"

export type RemittanceInputFields = {
  relayPointPublicId?: string | null | undefined
  amountXof?: string | number | null | undefined
  receivedAt?: string | Date | null | undefined
  reference?: string | null | undefined
  reason?: string | null | undefined
}

const MINUS_SIGNS = /[−–—]/g
// [[:space:]] de Ruby : il couvre l'espace insécable de « 10 000 », pas U+FEFF.
const SPACES = /[^\S\ufeff]|\u0085/g
const AMOUNT_FORMAT = /^-?\d{1,9}$/
const DIGITS_ONLY = /^-?\d+$/
const FUTURE_TOLERANCE_MS = 86_400_000
const DATE_TIME = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?\s*(?:Z|UTC|([+-])(\d{2}):?(\d{2}))?)?$/i

/** Ce qu'envoie un champ datetime-local, et ses formes ISO. Comme Time.utc en Ruby, un 30 février déborde sur mars. */
const toTime = (typed: string): Date | null => {
  const [, year, month, day, hour = 0, minute = 0, second = 0, fraction = "", sign, offsetHour, offsetMinute] =
    DATE_TIME.exec(typed.trim()) ?? []
  if (year === undefined) return null
  const [m, d, h, min, s] = [month, day, hour, minute, second].map(Number) as [number, number, number, number, number]
  if (m < 1 || m > 12 || d < 1 || d > 31 || min > 59 || s > 60 || h > 24 || (h === 24 && (min > 0 || s > 0))) return null
  const offset = sign === undefined ? 0 : Number(`${sign}1`) * (Number(offsetHour) * 60 + Number(offsetMinute))
  const time = new Date(0)
  time.setUTCFullYear(Number(year), m - 1, d)
  time.setUTCHours(h, min - offset, s, Number(fraction.slice(0, 3).padEnd(3, "0")))
  return time
}

const squished = (text: string | null | undefined): string | null => squish(text ?? "") || null

/** Un versement saisi à l'écran : montant entier signé non nul, motif requis s'il est négatif. */
export class RemittanceInput extends Validated {
  static readonly modelKey = "dtos/billing/remittance_input"
  static readonly REFERENCE_MAX = 60
  static readonly REASON_MAX = 200
  static readonly FUTURE_TOLERANCE_MS = FUTURE_TOLERANCE_MS

  readonly relayPointPublicId: string | null
  /** Tel que tapé ; `amount` en est la valeur. */
  readonly amountXof: string | null
  readonly receivedAt: Date | null
  readonly reference: string | null
  readonly reason: string | null
  readonly #receivedAtIsUnreadable: boolean
  readonly #clock: Clock

  constructor(input: RemittanceInputFields = {}, clock: Clock = systemClock) {
    super()
    const { receivedAt = null } = input
    this.relayPointPublicId = input.relayPointPublicId ?? null
    this.amountXof = input.amountXof?.toString() ?? null
    this.receivedAt = typeof receivedAt === "string" ? toTime(receivedAt) : receivedAt
    this.reference = squished(input.reference)
    this.reason = squished(input.reason)
    this.#receivedAtIsUnreadable = typeof receivedAt === "string" && !isBlank(receivedAt) && this.receivedAt === null
    this.#clock = clock
  }

  /** Le montant tapé peut porter des espaces (« 10 000 ») et un vrai signe moins ; rendu entier, ou null s'il n'en est pas un. */
  get amount(): number | null {
    return AMOUNT_FORMAT.test(this.#cleanedAmount) ? Number.parseInt(this.#cleanedAmount, 10) + 0 : null
  }

  get isCorrection(): boolean {
    return (this.amount ?? 0) < 0
  }

  protected validate(): void {
    this.requirePresence("relay_point_public_id", this.relayPointPublicId)
    this.#validateAmount()
    // Une date tapée mais illisible ne doit pas se changer en silence en « reçu maintenant ».
    if (this.#receivedAtIsUnreadable) this.errors.add("received_at", "invalid")
    if (this.receivedAt !== null && this.receivedAt.getTime() > this.#clock.now().getTime() + FUTURE_TOLERANCE_MS)
      this.errors.add("received_at", "in_the_future")
    this.#limit("reference", this.reference, RemittanceInput.REFERENCE_MAX)
    this.#limit("reason", this.reason, RemittanceInput.REASON_MAX)
    if (this.isCorrection) this.requirePresence("reason", this.reason)
  }

  get #cleanedAmount(): string {
    return (this.amountXof ?? "").replace(MINUS_SIGNS, "-").replace(SPACES, "")
  }

  #validateAmount(): void {
    if (isBlank(this.amountXof)) this.errors.add("amount_xof", "blank")
    else if (this.amount === null) this.errors.add("amount_xof", DIGITS_ONLY.test(this.#cleanedAmount) ? "too_large" : "not_an_integer")
    else if (this.amount === 0) this.errors.add("amount_xof", { code: "other_than", count: 0 })
  }

  #limit(attribute: string, value: string | null, maximum: number): void {
    if (value !== null && [...value].length > maximum) this.errors.add(attribute, { code: "too_long", count: maximum })
  }
}

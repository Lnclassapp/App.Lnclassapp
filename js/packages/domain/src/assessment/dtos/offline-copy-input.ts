import { Errors } from "../../shared/errors.ts"
import { isBlank, lengthOf } from "../entities/text.ts"
import { CopyInput } from "./copy-input.ts"

const UUID_V4 = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i
const TOKEN_MAX = 2_000
const TIME_MAX = 40
const ISO_8601 = /^[\t-\r ]*(-?\d+)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d+))?(?:Z|([+-])(\d\d)(?::?(\d\d))?)?[\t-\r ]*$/i

/** La charge postée, champ par champ : une clé de plus (score, provisional_percent, status…) n'est jamais lue. */
export type OfflineCopyFields = {
  clientCopyId?: unknown
  exercisePublicId?: unknown
  packToken?: unknown
  startedAt?: unknown
  submittedAt?: unknown
  answers?: unknown
}

export class OfflineCopyInput {
  static readonly modelKey = "dtos/assessment/offline_copy_input"
  static readonly UUID_V4 = UUID_V4
  static readonly TOKEN_MAX = TOKEN_MAX

  readonly clientCopyId: string | null
  readonly exercisePublicId: string | null
  readonly packToken: string | null
  readonly startedAt: Date | null
  readonly submittedAt: Date | null
  readonly answers: unknown
  /** Remplies par isValid. */
  errors = new Errors()

  constructor(fields: OfflineCopyFields) {
    this.clientCopyId = stringOrNull(fields.clientCopyId)
    this.exercisePublicId = stringOrNull(fields.exercisePublicId)
    this.packToken = stringOrNull(fields.packToken)
    this.startedAt = parseTime(fields.startedAt)
    this.submittedAt = parseTime(fields.submittedAt)
    this.answers = fields.answers === undefined ? {} : fields.answers
  }

  /** Les réponses, lues comme une copie en ligne ; la validité de ce CopyInput est celle des réponses. */
  toCopyInput({ sessionPublicId }: { sessionPublicId: string }): CopyInput {
    return new CopyInput({ sessionPublicId, answers: this.answers })
  }

  get isValid(): boolean {
    this.errors = new Errors()
    if (isBlank(this.exercisePublicId)) this.errors.add("exercise_public_id", "blank")
    if (!UUID_V4.test(this.clientCopyId ?? "")) this.errors.add("client_copy_id", "invalid")
    if (isBlank(this.packToken) || lengthOf(this.packToken ?? "") > TOKEN_MAX) this.errors.add("pack_token", "invalid")
    if (this.startedAt === null) this.errors.add("started_at", "invalid")
    if (this.submittedAt === null) this.errors.add("submitted_at", "invalid")
    if (!this.toCopyInput({ sessionPublicId: "offline" }).isValid) this.errors.add("answers", "invalid")
    return this.errors.empty
  }
}

const stringOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null)

/** Time.iso8601 de Ruby, à la milliseconde. Sans fuseau, l'heure est celle d'Abidjan (UTC). */
function parseTime(value: unknown): Date | null {
  if (typeof value !== "string" || value.length > TIME_MAX) return null

  const match = ISO_8601.exec(value)
  if (!match) return null

  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = match.slice(1, 7).map(Number)
  // Comme Time.utc : 24:00:00 et la seconde 60 passent, le 30 février glisse en mars.
  const isInRange = month >= 1 && month <= 12 && day >= 1 && day <= 31 && minute <= 59 && second <= 60
  if (!isInRange || hour > 24 || (hour === 24 && minute + second > 0)) return null

  const [fraction = "", sign = "+", offsetHours = "0", offsetMinutes = "0"] = match.slice(7)
  const offset = (sign === "-" ? -1 : 1) * (Number(offsetHours) * 60 + Number(offsetMinutes))
  const at = new Date(0)
  at.setUTCFullYear(year, month - 1, day)
  at.setUTCHours(hour, minute - offset, second, Number(fraction.slice(0, 3).padEnd(3, "0")))
  return Number.isNaN(at.getTime()) ? null : at
}

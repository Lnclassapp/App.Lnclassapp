import { Errors } from "../../shared/errors.ts"
import { isBlank, lengthOf } from "../entities/text.ts"
import { clean, isRecord, listOf, textOf } from "./posted.ts"

const INTEGER = /^\d+$/
// Au plus 6 cases par question (ADR cases §4), numérotées de 0 à 5.
const BLANKS_MAX = 6

/** Les champs tels que postés. Un champ absent (undefined) n'est pas un champ posté vide (null). */
export type AttemptInputFields = {
  sessionPublicId?: string | null
  questionId?: number | string | null
  answerIds?: unknown
  responseText?: unknown
  displayOrder?: unknown
  blanks?: unknown
}

export class AttemptInput {
  static readonly modelKey = "dtos/assessment/attempt_input"
  static readonly INTEGER = INTEGER
  /** Réponse courte (trous, nombre) : le use case la refuse au-delà. */
  static readonly RESPONSE_TEXT_MAX = 200
  /** Réponse rédigée : borne de la colonne question_attempts.response_text. */
  static readonly WRITTEN_TEXT_MAX = 2000
  static readonly BLANKS_MAX = BLANKS_MAX

  readonly sessionPublicId: string | null
  readonly questionId: number | null
  /** Une question à cocher ; une valeur qui n'est pas un nombre est ignorée. */
  readonly answerIds: readonly number[]
  /** null quand le champ n'est pas posté : seule une question à texte l'envoie, même vide. */
  readonly responseText: string | null
  /** L'ordre compte ; une valeur illisible reste, en -1, pour que la liste soit refusée entière. */
  readonly displayOrder: readonly number[]
  /** La saisie de chaque case, rangée par numéro ; vide pour une case sautée. */
  readonly blanks: readonly string[]
  /** Remplies par isValid. */
  errors = new Errors()
  readonly #areBlanksUnreadable: boolean

  constructor(fields: AttemptInputFields) {
    this.sessionPublicId = fields.sessionPublicId ?? null
    this.questionId = integerOf(fields.questionId ?? null)
    this.answerIds = [...new Set(listOf(fields.answerIds).map(textOf).filter(isInteger).map(Number))]
    this.responseText = fields.responseText === null || fields.responseText === undefined ? null : clean(textOf(fields.responseText))
    this.displayOrder = listOf(fields.displayOrder)
      .map(textOf)
      .map((index) => (isInteger(index) ? Number(index) : -1))
    const blanks = fields.blanks === undefined ? [] : readBlanks(fields.blanks)
    this.blanks = blanks ?? []
    this.#areBlanksUnreadable = blanks === null
  }

  get isValid(): boolean {
    this.errors = new Errors()
    const { responseText: text } = this
    if (isBlank(this.sessionPublicId)) this.errors.add("session_public_id", "blank")
    if (this.questionId === null) this.errors.add("question_id", "blank")
    // Une question à cocher n'envoie que answer_ids ; trous et nombre, response_text ; ordre et relier, display_order.
    if (text === null && this.displayOrder.length === 0 && this.blanks.length === 0 && this.answerIds.length === 0)
      this.errors.add("answer_ids", "blank")
    if (text !== null) this.#validateText(text)
    this.#validateBlanks()
    return this.errors.empty
  }

  /** Le DTO ne connaît pas le type de la question : il pose la borne la plus large (une réponse rédigée), le use case resserre. */
  #validateText(text: string): void {
    const isReadable = text.isWellFormed()
    if (isReadable && isBlank(text)) this.errors.add("response_text", "blank")
    // PostgreSQL refuse l'octet nul : refusé ici, en 422, plutôt qu'en erreur de la base.
    if (isReadable && text.includes("\0")) this.errors.add("response_text", "invalid")
    if (!isReadable) this.errors.add("response_text", "invalid")
    this.#limitText([text], AttemptInput.WRITTEN_TEXT_MAX)
  }

  /** Une case a les bornes d'une réponse courte ; l'erreur est celle de response_text, que l'écran sait dire. */
  #validateBlanks(): void {
    const isReadable = !this.#areBlanksUnreadable && this.blanks.every((text) => text.isWellFormed() && !text.includes("\0"))
    if (!isReadable) this.errors.add("response_text", "invalid")
    this.#limitText(this.blanks, AttemptInput.RESPONSE_TEXT_MAX)
  }

  #limitText(texts: readonly string[], count: number): void {
    if (texts.some((text) => lengthOf(text) > count)) this.errors.add("response_text", { code: "text_too_long", count })
  }
}

const isInteger = (text: string): boolean => INTEGER.test(text)

/** Le type :integer d'ActiveModel : « 12 » vaut 12, « abc » vaut 0, un texte vide vaut null. */
function integerOf(value: number | string | null): number | null {
  if (typeof value !== "string") return value === null ? null : Math.trunc(value)
  return isBlank(value) ? null : Number.parseInt(value, 10) || 0
}

/** Une table { "0": texte } ou une liste ; null pour toute autre forme (case hors bornes, valeur qui n'est pas un texte). */
function readBlanks(posted: unknown): string[] | null {
  if (!isRecord(posted) && !Array.isArray(posted)) return null

  const pairs = Object.entries(posted)
  if (pairs.length > BLANKS_MAX) return null

  const blanks: string[] = []
  for (const [key, text] of pairs) {
    if (!isInteger(key) || Number(key) >= BLANKS_MAX || typeof text !== "string") return null
    blanks[Number(key)] = clean(text)
  }
  return Array.from(blanks, (text) => text ?? "")
}

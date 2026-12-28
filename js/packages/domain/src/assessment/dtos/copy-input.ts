import { Errors } from "../../shared/errors.ts"
import { isBlank } from "../entities/text.ts"
import { AttemptInput } from "./attempt-input.ts"
import { isEmptyPost, isRecord, listOf, type PostedRecord } from "./posted.ts"

export class CopyInput {
  static readonly modelKey = "dtos/assessment/copy_input"
  /** Une copie n'a jamais plus de réponses ; le use case compare au nombre réel de questions. */
  static readonly MAX_ANSWERS = 100
  /** Les clés postées d'une réponse ; toute autre est ignorée. */
  static readonly FIELDS = ["answer_ids", "response_text", "display_order", "blanks"] as const
  static readonly INTEGER = AttemptInput.INTEGER

  readonly sessionPublicId: string | null
  /** Par identifiant de question ; null : la question est restée vide (texte vide, rien coché, aucun indice). */
  readonly answers: ReadonlyMap<number, AttemptInput | null>
  /** Remplies par isValid. */
  errors = new Errors()
  readonly #isUnreadable: boolean

  /** answers, tel que posté : { "<question_id>": { answer_ids: [], response_text: "", display_order: [], blanks: {} } }. */
  constructor({ sessionPublicId = null, answers = {} }: { sessionPublicId?: string | null; answers?: unknown }) {
    this.sessionPublicId = sessionPublicId
    const entries = isRecord(answers) ? Object.entries(answers) : null
    if (entries === null || entries.length > CopyInput.MAX_ANSWERS) {
      this.answers = new Map()
      this.#isUnreadable = true
      return
    }
    const readable = entries.filter(([key]) => CopyInput.INTEGER.test(key))
    this.#isUnreadable = readable.length < entries.length
    this.answers = new Map(readable.map(([key, fields]) => [Number(key), this.#entry(Number(key), fields)]))
  }

  get isValid(): boolean {
    this.errors = new Errors()
    if (isBlank(this.sessionPublicId)) this.errors.add("session_public_id", "blank")
    if (this.#isUnreadable) this.errors.add("answers", "invalid")
    return this.errors.empty
  }

  #entry(questionId: number, posted: unknown): AttemptInput | null {
    const fields = isRecord(posted) ? posted : {}
    if (isEmptyAnswer(fields)) return null

    return new AttemptInput({
      sessionPublicId: this.sessionPublicId,
      questionId,
      answerIds: fields.answer_ids,
      responseText: fields.response_text,
      displayOrder: fields.display_order,
      blanks: fields.blanks,
    })
  }
}

/** Rien de coché, texte vide, aucun indice d'affichage choisi (relier : « Choisis… » partout), aucune case remplie. */
const isEmptyAnswer = (fields: PostedRecord): boolean =>
  listOf(fields.answer_ids).every(isEmptyPost) &&
  isEmptyPost(fields.response_text) &&
  listOf(fields.display_order).every(isEmptyPost) &&
  hasEmptyBlanks(fields.blanks)

/** Une forme illisible n'est pas vide : AttemptInput la refuse. */
function hasEmptyBlanks(blanks: unknown): boolean {
  if (blanks === null || blanks === undefined) return true
  if (!isRecord(blanks) && !Array.isArray(blanks)) return false

  return Object.values(blanks).every((text) => typeof text === "string" && isEmptyPost(text))
}

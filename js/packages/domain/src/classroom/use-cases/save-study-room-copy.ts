import { charLength } from "../../school/entities/ruby-text.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { StudyRoomCopyRepositoryPort, StudyRoomCopyState } from "../ports/study-room-copy-repository-port.ts"
import type { StudyRoomJson } from "../ports/study-room-results-repository-port.ts"
import { isJsonObject } from "./support.ts"

/** stored : false pour une révision déjà dépassée ; revision : celle que la base garde. */
export type SavedStudyRoomCopy = { readonly stored: boolean; readonly revision: number }

type Dependencies = { policy: (state: StudyRoomCopyState) => boolean; copies: StudyRoomCopyRepositoryPort; clock: Clock }

/** revision et answers : le corps JSON du navigateur, jamais cru. */
type Input = { sessionId: number; studentId: number; revision: unknown; answers: unknown }

const MAX_TEXT = 2_000
const MAX_ITEMS = 20
const MAX_KEY = 40

/** Garde la copie d'un élève pendant la séance ; une révision ancienne n'écrase rien (ADR-0153). */
export class SaveStudyRoomCopy {
  static readonly MAX_TEXT = MAX_TEXT
  static readonly MAX_ITEMS = MAX_ITEMS

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * La décision se prend sous le verrou de la séance : l'heure, la participation et la version sont lues au même instant que l'écriture.
   * Refus : invalid, not_found, forbidden, expired (hors de la fenêtre, ou séance close).
   */
  async call({ sessionId, studentId, revision, answers }: Input): Promise<Result<SavedStudyRoomCopy>> {
    if (!isRevision(revision) || !isJsonObject(answers)) return failure("invalid")

    const { policy, copies, clock } = this.#deps
    return copies.locked({ sessionId, studentId }, async (state): Promise<Result<SavedStudyRoomCopy>> => {
      if (state === null) return failure("not_found")
      if (!policy(state)) return failure("forbidden")
      const at = clock.now()
      if (state.closed || !state.window.isOpen(at)) return failure("expired")
      if (!isWellFormed(answers, state.questionKeys)) return failure("invalid")
      if (revision <= state.revision) return success({ stored: false, revision: state.revision })

      await copies.store({ sessionId, studentId, revision, answers, at })
      return success({ stored: true, revision })
    })
  }
}

const isRevision = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0
const isText = (value: unknown): boolean => typeof value === "string" && charLength(value) <= MAX_TEXT

function isWellFormed(answers: StudyRoomJson, keys: readonly string[]): boolean {
  const entries = Object.entries(answers)
  return entries.length <= keys.length && entries.every(([key, value]) => keys.includes(key) && isValidValue(value))
}

function isValidValue(value: unknown): boolean {
  if (Array.isArray(value)) return value.length <= MAX_ITEMS && value.every(isText)
  if (!isJsonObject(value)) return isText(value)
  const entries = Object.entries(value)
  return entries.length <= MAX_ITEMS && entries.every(([key, text]) => charLength(key) <= MAX_KEY && isText(text))
}

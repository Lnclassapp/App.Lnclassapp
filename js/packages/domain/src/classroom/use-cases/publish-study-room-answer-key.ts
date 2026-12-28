import { strip } from "../../identity/validation.ts"
import { charLength } from "../../school/entities/ruby-text.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { StudyRoomRetention } from "../entities/study-room-retention.ts"
import type { StudyRoomViewer } from "../entities/study-room-viewer.ts"
import type { StudyRoomResultsPolicy } from "../policies/study-room-results-policy.ts"
import type { StudyRoomResultsRepositoryPort } from "../ports/study-room-results-repository-port.ts"
import { isJsonObject } from "./support.ts"

type Dependencies = {
  policy: (typeof StudyRoomResultsPolicy)["read"]
  results: Pick<StudyRoomResultsRepositoryPort, "locked" | "publishKey">
  clock: Clock
}

type Input = {
  sessionId: number
  viewer: StudyRoomViewer
  /** { clé de question : texte du corrigé }, jamais cru. */
  entries: unknown
}

const MAX_TEXT = 2_000

/** Publie, une seule fois, le corrigé écrit à la main d'un sujet libre. */
export class PublishStudyRoomAnswerKey {
  static readonly MAX_TEXT = MAX_TEXT

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : not_found, forbidden, unavailable (avant la clôture), expired, conflict (déjà publié), invalid. */
  call({ sessionId, viewer, entries }: Input): Promise<Result> {
    const { policy, results, clock } = this.#deps
    return results.locked({ sessionId, viewer }, async (state) => {
      if (!state?.subject) return failure("not_found")
      if (!policy(viewer, state)?.publishing) return failure("forbidden")
      const at = clock.now()
      if (state.window.state(at) !== "closed") return failure("unavailable")
      if (StudyRoomRetention.isExpired(state.window.endsAt, at)) return failure("expired")
      if (state.keyPublished) return failure("conflict")
      const cleaned = clean(entries, state.questionKeys)
      if (cleaned === null) return failure("invalid")

      await results.publishKey({ sessionId, entries: cleaned, viewer, at })
      return success()
    })
  }
}

/** null si une clé est inconnue, un texte trop long ou tout vide. */
function clean(entries: unknown, keys: readonly string[]): Record<string, string> | null {
  if (!isJsonObject(entries)) return null

  const cleaned: Record<string, string> = {}
  for (const [key, value] of Object.entries(entries)) {
    if (!keys.includes(key) || typeof value !== "string" || charLength(value) > MAX_TEXT) return null
    const text = strip(value)
    if (text !== "") cleaned[key] = text
  }
  return Object.keys(cleaned).length > 0 ? cleaned : null
}

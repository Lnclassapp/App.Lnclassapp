import { strip } from "../../identity/validation.ts"
import { charLength } from "../../school/entities/ruby-text.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { StudyRoomVerdict } from "../entities/study-room-grading.ts"
import { StudyRoomRetention } from "../entities/study-room-retention.ts"
import { type StudyRoomScale, StudyRoomScoring } from "../entities/study-room-scoring.ts"
import type { StudyRoomViewer } from "../entities/study-room-viewer.ts"
import type { StudyRoomResultsPolicy } from "../policies/study-room-results-policy.ts"
import type { StudyRoomResultsRepositoryPort } from "../ports/study-room-results-repository-port.ts"
import { isJsonObject } from "./support.ts"

type Dependencies = {
  policy: (typeof StudyRoomResultsPolicy)["read"]
  results: Pick<StudyRoomResultsRepositoryPort, "locked" | "storeGrade">
  clock: Clock
}

type Input = {
  sessionId: number
  viewer: StudyRoomViewer
  studentId: number
  /** { q1: "correct" | "wrong" | "" } ; une question laissée vide n'est pas marquée. Jamais cru. */
  marks: unknown
  /** L'appréciation, ou vide ; une marque ou une appréciation au moins. */
  comment: string | null
}

type Grade = {
  readonly mark: number | null
  readonly questionPoints: Readonly<Record<string, number>> | null
  readonly comment: string | null
}

const MAX_COMMENT = 1_000
const isVerdict = (value: unknown): value is Exclude<StudyRoomVerdict, "blank"> => value === "correct" || value === "wrong"

/** Seul un sujet libre se marque par question ; un sujet corrigé seul se note tout seul et reçoit une appréciation. */
export class GradeStudyRoomCopy {
  static readonly MAX_COMMENT = MAX_COMMENT

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : not_found (séance absente ou élève non inscrit), forbidden, unavailable, expired, invalid. */
  call({ sessionId, viewer, studentId, marks, comment }: Input): Promise<Result> {
    const { policy, results, clock } = this.#deps
    return results.locked({ sessionId, viewer, targetStudentId: studentId }, async (state) => {
      if (!state?.subject) return failure("not_found")
      if (!policy(viewer, state)?.grading) return failure("forbidden")
      const now = clock.now()
      if (state.window.state(now) !== "closed") return failure("unavailable")
      if (StudyRoomRetention.isExpired(state.window.endsAt, now)) return failure("expired")
      if (!state.targetEnrolled) return failure("not_found")

      const scale = state.automatic ? {} : StudyRoomScoring.manualScale(state.questionKeys)
      const grade = parse(marks, scale, comment)
      if (grade === null) return failure("invalid")

      await results.storeGrade({ sessionId, studentId, ...grade, viewer })
      return success()
    })
  }
}

/**
 * null si rien n'est valable. Aucune marque soumise : mark et questionPoints restent null et ne touchent pas la note déjà donnée.
 * questionPoints : les points de chaque question marquée (sa part si juste, sinon 0).
 */
function parse(rawMarks: unknown, scale: StudyRoomScale, rawComment: string | null): Grade | null {
  const text = strip(rawComment ?? "")
  if (charLength(text) > MAX_COMMENT || !isJsonObject(rawMarks)) return null

  const verdicts: Record<string, StudyRoomVerdict> = {}
  const questionPoints: Record<string, number> = {}
  for (const [key, value] of Object.entries(rawMarks)) {
    if (value === null || value === "") continue
    const share = Object.hasOwn(scale, key) ? scale[key] : undefined
    if (share === undefined || !isVerdict(value)) return null
    verdicts[key] = value
    questionPoints[key] = value === "correct" ? share : 0
  }

  const comment = text === "" ? null : text
  if (Object.keys(verdicts).length === 0) return comment === null ? null : { mark: null, questionPoints: null, comment }
  return { mark: StudyRoomScoring.mark(scale, verdicts), questionPoints, comment }
}

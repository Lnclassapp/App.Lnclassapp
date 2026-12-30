import type { PushCandidate } from "@lnclass/domain/communication/entities/push-candidate"
import type { PushCandidatesPort } from "@lnclass/domain/communication/ports/push-candidates-port"
import { Announcement } from "./push-candidates/announcement.ts"
import { AssignmentDue } from "./push-candidates/assignment-due.ts"
import { AssignmentNew } from "./push-candidates/assignment-new.ts"
import { Inactive } from "./push-candidates/inactive.ts"
import { QuizPrep } from "./push-candidates/quiz-prep.ts"
import { Result } from "./push-candidates/result.ts"
import { TeacherAssignment } from "./push-candidates/teacher-assignment.ts"
import { Unfinished } from "./push-candidates/unfinished.ts"

const SOURCES = [Inactive, AssignmentDue, AssignmentNew, QuizPrep, Announcement, Result, Unfinished, TeacherAssignment] as const

/** Les candidats des huit motifs, réunis ; chaque source lit son motif, rien d'autre. */
export class PushCandidates implements PushCandidatesPort {
  static readonly SOURCES = SOURCES
  readonly #sources: readonly PushCandidatesPort[]

  constructor({ sources = SOURCES.map((Source) => new Source()) }: { sources?: readonly PushCandidatesPort[] } = {}) {
    this.#sources = sources
  }

  async for(input: { now: Date; userIds?: readonly number[] | null }): Promise<PushCandidate[]> {
    const candidates: PushCandidate[] = []
    for (const source of this.#sources) candidates.push(...(await source.for(input)))
    return candidates
  }
}

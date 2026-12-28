import type { StudyRoomAnswerKey } from "./study-room-answer-key.ts"
import type { StudyRoomCopyView } from "./study-room-copy-view.ts"
import type { StudyRoomData } from "./study-room-grading.ts"
import type { StudyRoomRankEntry, StudyRoomScale } from "./study-room-scoring.ts"

/** Ce qu'un lecteur voit d'une séance terminée : questions et barème, corrigé, copies lisibles, classement, droits d'écriture. */
export type StudyRoomResults = {
  readonly questions: readonly StudyRoomData[]
  readonly scale: StudyRoomScale
  readonly key: StudyRoomAnswerKey
  readonly copies: readonly StudyRoomCopyView[]
  readonly ranking: readonly StudyRoomRankEntry[]
  readonly canReadCopies: boolean
  readonly canRank: boolean
  readonly canGrade: boolean
  readonly canPublish: boolean
}

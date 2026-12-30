import type { StudyRoomVerdict } from "./study-room-grading.ts"

/**
 * Une copie telle que le lecteur a le droit de la voir : verdicts, points et appréciation seulement pour l'élève lui-même et les
 * correcteurs ; mark : la note sur 20, que le classement montre à tous.
 */
export type StudyRoomCopyView = {
  readonly studentPublicId: string
  readonly name: string
  readonly own: boolean
  readonly answers: Readonly<Record<string, unknown>>
  readonly verdicts: Readonly<Record<string, StudyRoomVerdict>>
  readonly points: Readonly<Record<string, number>>
  readonly mark: number | null
  readonly comment: string | null
}

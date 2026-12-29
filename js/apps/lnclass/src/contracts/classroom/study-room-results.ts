import { z } from "zod"
import type { StudyRoomAnswers, StudyRoomQuestion, StudyRoomRef } from "./study-room-copies.ts"

export type StudyRoomVerdict = "correct" | "wrong" | "blank"
/** Verdicts, points, note et appréciation : seulement pour l'auteur de la copie et les correcteurs. */
export type StudyRoomResultCopy = {
  /** Pour le formulaire de note du correcteur ; null pour tout autre lecteur. */
  studentPublicId: string | null
  name: string
  own: boolean
  answers: StudyRoomAnswers
  verdicts: Readonly<Record<string, StudyRoomVerdict>>
  points: Readonly<Record<string, number>>
  mark: number | null
  comment: string | null
}
export type StudyRoomRank = { rank: number | null; name: string; mark: number | null; own: boolean }

export type StudyRoomResultsModel = {
  publicId: string
  title: string
  room: StudyRoomRef
  questions: StudyRoomQuestion[]
  /** Clé de question : sa part des 20 points. */
  scale: Readonly<Record<string, number>>
  key: { kind: "automatic" | "manual" | "pending"; entries: Readonly<Record<string, { text?: string; explanation?: string }>> }
  copies: StudyRoomResultCopy[]
  ranking: StudyRoomRank[]
  canReadCopies: boolean
  canGrade: boolean
  canPublish: boolean
}

/** Jugés par les use cases ; une forme inattendue vaut absente, comme `permit`. */
export const AnswerKeyBody = z.object({ entries: z.record(z.string(), z.unknown()).catch({}) })
/** marks : transmis tel quel, une liste ou un texte est refusé par le use case. */
export const GradeBody = z.object({ marks: z.unknown().optional(), comment: z.string().nullable().catch(null) })

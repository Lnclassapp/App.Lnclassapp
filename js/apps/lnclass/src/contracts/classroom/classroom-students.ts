import type { Trend } from "@lnclass/domain/assessment/entities/comprehension"
import type { BadgeLevel } from "@lnclass/domain/assessment/entities/grading"
import { z } from "zod"

export type StudentFileStudent = {
  publicId: string
  displayName: string
  /** Masqué : « 07 •• •• •• 04 ». */
  contact: string | null
  photoUrl: string | null
  joinedOn: string
}
/** Un devoir de la classe, vu par la fiche d'un élève ; gradeOn20 : sa meilleure note, null sans médaille gagnée. */
export type StudentFileAssignment = {
  publicId: string
  exerciseTitle: string
  materialName: string
  materialCategory: string
  dueOn: string | null
  /** late : rendu en retard ; overdue : pas fait, échéance passée. */
  status: "done" | "late" | "pending" | "overdue"
  doneOn: string | null
  trend: Trend | null
  /** null sans session faite, comme bestSessionPublicId. */
  sessionsCount: number | null
  bestSessionPublicId: string | null
  gradeOn20: number | null
  medal: BadgeLevel | null
}
export type SelfPractice = {
  sessionPublicId: string
  exerciseTitle: string
  materialName: string
  materialCategory: string
  completedOn: string
  gradeOn20: number | null
  medal: BadgeLevel | null
}

/** GET /classrooms/:classroom_public_id/students/:student_public_id. */
export type StudentFileModel = {
  classroom: { publicId: string; name: string }
  student: StudentFileStudent
  doneCount: number
  assignedCount: number
  badgeCounts: Record<BadgeLevel, number>
  assignments: StudentFileAssignment[]
  selfPractice: SelfPractice[]
  selfPracticeTotal: number
  /** « 30 derniers jours ». */
  selfPracticeDays: number
  canRemove: boolean
  /** ?remove=1 : la fenêtre « Retirer » est déjà ouverte. */
  removing: boolean
}

export const StudentFileQueryParams = z.object({ remove: z.string().default("") })
/** origin « file » : retiré depuis la fiche, qui n'existe plus ; la réponse mène à la page de la classe. */
export const RemoveStudentBody = z.object({ origin: z.string().nullable().default(null).catch(null) })

import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"

/** La pilule « ▲ Assigné » d'un exercice qui vient de partir dans le devoir. */
export type BatchedAssignment = { exercisePublicId: string; title: string; assignmentPublicId: string; dueOn: CalendarDate | null }

/** message : « C'est fait — … », null si tout était déjà assigné ; skipped : « Déjà assigné : … ». La sélection peut alors se vider. */
export type SentBatchReply = {
  classroomPublicId: string
  classroomName: string
  message: string | null
  skipped: string | null
  created: BatchedAssignment[]
}

/** exercise_public_ids arrive tel quel : le use case trie (texte seulement, doublons, bornes). */
export const AssignmentBatchBody = z.object({
  exercise_public_ids: z.unknown().optional(),
  weekdays: z
    .union([z.string(), z.array(z.string())])
    .nullable()
    .optional(),
  expected_due_on: z.string().nullable().optional(),
})

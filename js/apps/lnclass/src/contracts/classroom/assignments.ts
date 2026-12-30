import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"

/** La fenêtre « Quels jours voyez-vous la <classe> ? », ouverte par « Assigner » quand les jours manquent. */
export type NewAssignmentModel = {
  classroomPublicId: string
  classroomName: string
  exercisePublicId: string
  /** La date du serveur : l'horloge du téléphone ne décide pas de la prochaine séance. */
  today: CalendarDate
}

/** weekdays absent : la fenêtre des jours n'a pas été montrée ; [] : montrée, rien de coché. */
export const AssignmentBody = z
  .object({
    assignable_type: z.string().nullish().catch(undefined),
    assignable_key: z.string().nullish().catch(undefined),
    weekdays: z.array(z.string()).optional().catch(undefined),
    card: z.string().optional().catch(undefined),
  })
  // params.expect(assignment: …) refuse un envoi sans aucun de ses champs.
  .refine((body) => body.assignable_type !== undefined || body.assignable_key !== undefined || body.weekdays !== undefined)

/** La classe voyage dans le corps (bouton) ou dans l'adresse (« Annuler »). */
export const ArchiveParams = z.object({ classroom_public_id: z.string().optional() })
export const NewAssignmentQuery = z.object({
  assignable_key: z.string().default(""),
  compact: z.string().optional(),
  card: z.string().optional(),
})

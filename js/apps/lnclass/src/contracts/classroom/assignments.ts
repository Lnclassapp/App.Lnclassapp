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

/** Le retrait d'une assignation tout juste créée : le bouton « Annuler » de la notification. */
export type UndoAction = { label: string; href: string; method: "patch" }
/** card=1 : la carte de l'exercice reçoit le message avec son bouton ; ailleurs, le message suit le chemin ordinaire (flash). */
export type AssignedReply = { message?: string; undo?: UndoAction }

/** weekdays absent : la fenêtre des jours n'a pas été montrée ; [] : montrée, rien de coché. */
export const AssignmentBody = z
  .object({
    assignable_type: z.string().nullable().optional(),
    assignable_key: z.string().nullable().optional(),
    weekdays: z.array(z.string()).optional(),
    card: z.string().optional(),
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

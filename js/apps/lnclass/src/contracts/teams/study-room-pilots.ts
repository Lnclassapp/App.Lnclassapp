import { z } from "zod"

export type PilotScope = "level" | "classroom"
export type PilotTarget = {
  /** Le slug du niveau ou le public_id de la classe. */
  key: string
  name: string
  enabled: boolean
  /** Une classe dont le niveau est déjà au pilote. */
  enabledByLevel: boolean
}
export type StudyRoomPilotsModel = {
  levels: PilotTarget[]
  schools: { publicId: string; name: string }[]
  school: string | null
  classrooms: PilotTarget[]
}

export const PilotQuery = z.object({ school: z.string().optional() })
/** Une valeur d'une autre forme vaut absente, comme `permit`. */
export const PilotBody = z.object({
  scope: z.string().nullable().default(null).catch(null),
  key: z.string().default("").catch(""),
  enabled: z.string().optional().catch(undefined),
  school: z.string().optional().catch(undefined),
})

import { z } from "zod"
import { someField } from "../some-field.ts"

export type NewRemittanceModel = {
  /** [nom, public_id] */
  relayPoints: [name: string, publicId: string][]
  /** received_at : « 2026-11-13T12:00 », ce que lit un champ datetime-local. */
  values: { relay_point_public_id: string | null; received_at: string }
}

const text = z.string().optional()
export const RemittanceQuery = z.object({ relay_point_public_id: text })
export const RemittanceBody = someField(
  z.object({ relay_point_public_id: text, amount_xof: text, received_at: text, reference: text, reason: text }),
)

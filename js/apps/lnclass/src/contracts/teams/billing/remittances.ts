import { z } from "zod"
import { sentText, someField } from "../some-field.ts"

export type NewRemittanceModel = {
  /** [nom, public_id] */
  relayPoints: [name: string, publicId: string][]
  /** received_at : « 2026-11-13T12:00 », ce que lit un champ datetime-local. */
  values: { relay_point_public_id: string | null; received_at: string }
}

export const RemittanceQuery = z.object({ relay_point_public_id: sentText })
export const RemittanceBody = someField(
  z.object({ relay_point_public_id: sentText, amount_xof: sentText, received_at: sentText, reference: sentText, reason: sentText }),
)

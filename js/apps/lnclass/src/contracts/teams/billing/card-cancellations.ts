import { z } from "zod"
import { sentText } from "../some-field.ts"

export type CancellableCardModel = {
  serial: number
  serialLabel: string
  relayPointName: string | null
  state: "issued" | "activated" | "cancelled"
  cancelReason: string | null
}
/** Sans numéro tapé : ni carte ni erreur. Une carte inconnue répond 404 avec ce même modèle. */
export type CardCancellationModel = { card: CancellableCardModel | null; error: string | null }
/** Le refus d'une annulation (422, 404) rend la carte à jour. */
export type RefusedCancellation = { card: CancellableCardModel | null; errors: { base: string[] } }

export const CardCancellationQuery = z.object({ serial: z.string().optional() })
export const CardCancellationBody = z.object({ serial: sentText, reason: sentText })

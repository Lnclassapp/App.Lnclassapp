import { z } from "zod"
import type { SubscriptionModel } from "./subscriptions.ts"

/** Un code absent ou qui n'est pas un texte est un code inconnu, jamais une requête refusée. */
export const ActivationBody = z.object({ code: z.unknown().optional() })

/** Le refus d'un code (422, 429) rend la page à jour : l'accès a pu changer entre-temps. */
export type RefusedActivation = SubscriptionModel & { errors: { code: string[] } }

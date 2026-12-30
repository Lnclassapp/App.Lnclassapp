import type { Door } from "@lnclass/domain/analytics/entities/door"
import { z } from "zod"
import { LooseText } from "./loose-text.ts"

/** Une porte « Bientôt disponible » touchée. */
export type FeatureInterestInput = { feature: Door }

export const FeatureInterestBody = z.object({ feature: LooseText })

import type { LostReason } from "@lnclass/domain/crm/entities/account"
import type { DisplayedStage, TypeableStage } from "@lnclass/domain/crm/entities/stage"
import { z } from "zod"
import type { Member } from "./follow-ups.ts"

/** GET /teams/schools/:school_public_id/stage : « Étape et responsable », et les valeurs de ses deux formulaires. */
export type StageModel = {
  schoolPublicId: string
  /** Calculée d'après l'étape saisie et l'usage réel. */
  stage: DisplayedStage
  ownerName: string | null
  /** Un responsable est noté, mais on ne peut plus lui confier d'école. */
  ownerUnavailable: boolean
  members: Member[]
  values: { stage: TypeableStage; lost_reason: LostReason | null; owner_public_id: string }
}

const text = z.string().nullable().default(null).catch(null)
export const StageBody = z.object({ stage: text, lost_reason: text })

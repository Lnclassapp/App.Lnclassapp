import type { InteractionKind, InteractionOutcome, InteractionSource } from "@lnclass/domain/crm/entities/interaction"
import { z } from "zod"
import type { GenerationModel } from "./generations.ts"

/** Le formulaire « Noter un échange », vide ou rempli par une dictée. */
export type InteractionFormModel = {
  schoolPublicId: string
  values: {
    source: InteractionSource
    kind: InteractionKind | null
    outcome: InteractionOutcome | null
    contact_name: string | null
    contact_public_id: string | null
    next_step: string | null
    note: string | null
    /** « 2026-12-28T09:30 », l'heure d'Abidjan. */
    occurred_at: string
    create_follow_up: boolean
    follow_up_due_on: string
  }
  contacts: { publicId: string; name: string }[]
}

/** GET /teams/schools/:school_public_id/dictation/new ; `prefill` avec `?generation=`. */
export type NewDictationModel = {
  schoolPublicId: string
  prefill: { generationPublicId: string; structured: boolean; form: InteractionFormModel } | null
}

/** Sans fichier du tout, le « Réessayer » d'un échec : l'enregistreur revient, sans message. */
export const DictationBody = z.object({ audio: z.unknown().optional() })
/** POST /teams/schools/:school_public_id/dictation ; null : l'enregistreur revient. */
export type DictationReply = { generation: GenerationModel | null }

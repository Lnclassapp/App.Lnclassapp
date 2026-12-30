import type { InteractionKind, InteractionOutcome } from "@lnclass/domain/crm/entities/interaction"
import { z } from "zod"

export type InteractionRow = {
  kind: InteractionKind
  outcome: InteractionOutcome
  isDictated: boolean
  /** null : ancien membre. */
  authorName: string | null
  /** ISO 8601. */
  occurredAt: string
  contactName: string | null
  nextStep: string | null
  note: string | null
}
/** GET /teams/schools/:school_public_id/interactions?page : 20 échanges, du plus récent au plus ancien. */
export type InteractionsModel = { schoolPublicId: string; page: number; hasOlder: boolean; interactions: InteractionRow[] }

const text = z.string().nullish().catch(undefined)
/** POST /teams/schools/:school_public_id/interactions ; sans aucun champ connu : 400, comme `params.expect`. */
export const InteractionBody = z
  .object({
    kind: text,
    outcome: text,
    occurred_at: text,
    contact_public_id: text,
    contact_name: text,
    next_step: text,
    note: text,
    create_follow_up: z.union([z.string(), z.boolean()]).nullish().catch(undefined),
    follow_up_due_on: text,
    source: text,
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined))

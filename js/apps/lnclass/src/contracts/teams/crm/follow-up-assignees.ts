import { z } from "zod"
import type { Member } from "./follow-ups.ts"

/** GET /teams/follow-ups/:follow_up_public_id/assignee/edit ; un destinataire indisponible n'est pas proposé : rien n'est choisi. */
export type EditFollowUpAssigneeModel = { followUpPublicId: string; members: Member[]; values: { assignee_public_id: string | null } }

export const FollowUpAssigneeBody = z.object({ assignee_public_id: z.string().nullable().default(null).catch(null) })

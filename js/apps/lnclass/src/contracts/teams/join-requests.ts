import { z } from "zod"

/** Une décision absente ou inconnue est refusée par le use case. */
export const JoinRequestBody = z.object({ decision: z.string().catch("") })

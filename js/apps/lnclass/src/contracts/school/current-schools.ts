import { z } from "zod"

export const CurrentSchoolBody = z.object({ school_public_id: z.string().nullish().catch(undefined) })

import type { GenerationModel } from "./generations.ts"

/** POST /teams/schools/:school_public_id/briefing ; 409 si une préparation est en cours, 503 si la file refuse. */
export type BriefingReply = { generation: GenerationModel }

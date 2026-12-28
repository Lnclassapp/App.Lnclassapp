import type { GenerationModel } from "./generations.ts"

/** GET /teams/follow-ups/:follow_up_public_id/whatsapp-draft/new */
export type NewWhatsappDraftModel = { followUpPublicId: string; reason: string; configured: boolean }
/** POST /teams/follow-ups/:follow_up_public_id/whatsapp-draft ; busy : un brouillon est en cours pour une autre relance de l'école. */
export type WhatsappDraftReply = { generation: GenerationModel } | { refusal: "busy" | "unavailable" }

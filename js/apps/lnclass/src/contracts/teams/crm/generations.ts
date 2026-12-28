import type { GenerationErrorCode, GenerationStatus } from "@lnclass/domain/crm/entities/generation"

export type BriefingReady = {
  /** Cinq lignes au plus. */
  lines: string[]
  /** L'instant de la demande, en ISO 8601. */
  createdAt: string
}
/** Un contact de l'école qui a un numéro : c'est la personne qui ouvre WhatsApp et envoie. */
export type WhatsappRecipient = { name: string; phone: string }
export type WhatsappDraftReady = { text: string; recipients: WhatsappRecipient[] }
/** L'adresse du formulaire « Noter un échange » déjà rempli. */
export type DictationReady = { prefillPath: string }
export type PedagogyReady = { lines: string[] }

/** GET /teams/generations/:public_id : relu toutes les 2 s tant que la génération est en cours. `ready` : null tant qu'elle n'est pas finie. */
export type GenerationModel = {
  publicId: string
  status: GenerationStatus
  errorCode: GenerationErrorCode | null
  /** L'adresse (POST) de « Réessayer » ; null si l'école ou la relance n'existe plus. */
  retryHref: string | null
} & (
  | { kind: "briefing"; ready: BriefingReady | null }
  | { kind: "whatsapp_draft"; ready: WhatsappDraftReady | null }
  | { kind: "dictation"; ready: DictationReady | null }
  | { kind: "pedagogy_report"; ready: PedagogyReady | null }
)
export type GenerationOf<K extends GenerationModel["kind"]> = Extract<GenerationModel, { kind: K }>

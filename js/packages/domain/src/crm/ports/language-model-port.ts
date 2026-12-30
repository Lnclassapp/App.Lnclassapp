import type { Result } from "../../shared/result.ts"
import type { PromptMessage } from "../entities/briefing-prompt.ts"

export type ModelAudio = { readonly data: Uint8Array; readonly format: "webm" | "ogg" | "mp4" }
export type ModelAnswer = {
  readonly text: string
  readonly model: string | null
  readonly inputTokens: number | null
  readonly outputTokens: number | null
  readonly durationMs: number
}

/** Un modèle de langage, jamais appelé depuis une requête web. */
export interface LanguageModelPort {
  /** → unavailable { reason: ["not_configured" | "timeout" | "provider_error" | "invalid_response"] } */
  complete(input: {
    messages: readonly PromptMessage[]
    model: string | null
    maxTokens: number
    json?: boolean
    audio?: ModelAudio | null
  }): Promise<Result<ModelAnswer>>
}

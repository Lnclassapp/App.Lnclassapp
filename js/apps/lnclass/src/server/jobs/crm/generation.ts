import { db } from "@lnclass/db"
import type { PromptMessage } from "@lnclass/domain/crm/entities/briefing-prompt"
import { Generation, type GenerationErrorCode } from "@lnclass/domain/crm/entities/generation"
import type { GenerationRepositoryPort } from "@lnclass/domain/crm/ports/generation-repository-port"
import type { LanguageModelPort, ModelAudio } from "@lnclass/domain/crm/ports/language-model-port"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { config } from "#server/config.ts"
import { describeError, log } from "#server/http/log.ts"
import { OpenRouterLanguageModel } from "#server/infrastructure/crm/gateways/open-router-language-model.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { fileStore, type Slot } from "#server/infrastructure/shared/file-store.ts"

export type GenerationPayload = { publicId: string }
/** Ce qui distingue un assistant d'un autre. */
export type GenerationPlan = {
  /** Lu à chaque appel : le réglage peut changer. */
  readonly model: () => string
  readonly maxTokens: number
  readonly json?: boolean
  /** null : rien à générer (une école sans activité) ; la réponse est dite inutilisable, sans appel. */
  messages(generation: Generation): Promise<readonly PromptMessage[] | null>
  /** Le texte du modèle → le contenu gardé ; null s'il est illisible. */
  content(text: string): string | null
}
export type GenerationTools = { languageModel?: LanguageModelPort; repository?: GenerationRepositoryPort }

const logger = { warn: (message: string) => log.warn("crm_language_model", { message }) }
const AUDIO_FORMATS: Readonly<Record<string, ModelAudio["format"]>> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4" }

/**
 * Appelle le modèle hors requête web, garde le texte, le modèle, les jetons et la durée (ou le code d'échec), puis efface l'audio.
 * Une panne du fournisseur revient en échec ; une exception est donc un bug : la génération est fermée, puis l'erreur repart.
 */
export async function performGeneration(plan: GenerationPlan, publicId: string, tools: GenerationTools = {}): Promise<void> {
  let original: unknown = null
  try {
    await generate(plan, publicId, tools)
  } catch (error) {
    original = error
    throw error
  } finally {
    await purgeAudio(publicId, original)
  }
}

async function generate(plan: GenerationPlan, publicId: string, tools: GenerationTools): Promise<void> {
  const repository = tools.repository ?? new GenerationRepository()
  const generation = await repository.findByPublicId({ publicId })
  if (!generation?.isPending) return

  const started = performance.now()
  const elapsed = () => Math.round(performance.now() - started)
  const fail = (errorCode: GenerationErrorCode) => repository.markFailed({ publicId, errorCode, durationMs: elapsed() })
  try {
    const messages = await plan.messages(generation)
    if (messages === null) return void (await fail("invalid_response"))

    const languageModel = tools.languageModel ?? new OpenRouterLanguageModel({ apiKey: config().languageModels.apiKey, logger })
    const result = await languageModel.complete({
      messages,
      model: plan.model(),
      maxTokens: plan.maxTokens,
      json: plan.json ?? false,
      audio: await audioOf(publicId),
    })
    if (!result.ok) return void (await fail(errorCodeOf(result.errors.reason?.[0])))

    const { text, model, inputTokens, outputTokens, durationMs } = result.value
    const content = isBlank(text) ? null : plan.content(text)
    if (content === null || isBlank(content)) return void (await fail("invalid_response"))
    await repository.complete({ publicId, content, model, inputTokens, outputTokens, durationMs })
  } catch (error) {
    // Ni le prompt ni le corps de la réponse.
    log.error("crm_generation_failed", { ...describeError(error), generation: publicId })
    await fail("provider_error").catch((failure: unknown) =>
      log.error("crm_generation_not_closed", { generation: publicId, error: className(failure) }),
    )
    throw error
  }
}

const errorCodeOf = (reason: unknown): GenerationErrorCode => Generation.ERROR_CODES.find((known) => known === reason) ?? "provider_error"
export const className = (error: unknown): string => (error instanceof Error ? error.name : typeof error)

/** La pièce privée d'une génération ; null si la génération est inconnue. */
export async function audioSlot(publicId: string): Promise<Slot | null> {
  const row = await db().selectFrom("crm_generations").select("id").where("public_id", "=", publicId).executeTakeFirst()
  return row ? { recordType: "Orm::CrmGeneration", recordId: row.id, name: "audio" } : null
}

async function audioOf(publicId: string): Promise<ModelAudio | null> {
  const slot = await audioSlot(publicId)
  const file = slot && (await fileStore.read(slot))
  if (!file) return null
  const format = AUDIO_FORMATS[file.contentType ?? ""]
  if (!format) throw new Error(`type audio inattendu : ${file.contentType}`)
  return { data: file.data, format }
}

/**
 * En succès, en échec et quand la génération n'est plus en attente : l'enregistrement ne reste jamais après la tâche. Une purge
 * qui échoue est signalée, sauf si une erreur d'origine est déjà en route : elle prime.
 */
async function purgeAudio(publicId: string, original: unknown): Promise<void> {
  try {
    const slot = await audioSlot(publicId)
    if (slot) await fileStore.purge(slot)
  } catch (error) {
    log.error("crm_audio_not_purged", { generation: publicId, error: className(error) })
    if (original === null) throw error
  }
}

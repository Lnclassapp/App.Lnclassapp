import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { GenerationKind } from "@lnclass/domain/crm/entities/generation"
import { Generation, type GenerationFields } from "@lnclass/domain/crm/entities/generation"
import type { LanguageModelPort, ModelAnswer } from "@lnclass/domain/crm/ports/language-model-port"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { fileStore, type Slot } from "#server/infrastructure/shared/file-store.ts"

type Call = Parameters<LanguageModelPort["complete"]>[0]

/** Le modèle, sans réseau : répond le texte donné et garde ce qu'il a reçu. */
export class FakeLanguageModel implements LanguageModelPort {
  readonly calls: Call[] = []
  answer: () => Result<ModelAnswer> | Promise<Result<ModelAnswer>>

  constructor(text: string) {
    this.answer = () => success({ text, model: "fake/text", inputTokens: 7, outputTokens: 9, durationMs: 5 })
  }

  failWith(reason: string): this {
    this.answer = () => failure("unavailable", { reason: [reason] })
    return this
  }

  async complete(call: Call): Promise<Result<ModelAnswer>> {
    this.calls.push(call)
    return this.answer()
  }

  /** Tout le texte envoyé. */
  get sent(): string {
    return this.calls.flatMap(({ messages }) => messages.map(({ content }) => content)).join("\n")
  }
}

const generations = new GenerationRepository()
const USED = { model: "m", inputTokens: 1, outputTokens: 1, durationMs: 1 }

export async function pendingGeneration(
  schoolId: number,
  kind: GenerationKind = "briefing",
  given: Partial<GenerationFields> = {},
): Promise<string> {
  const requestedById = given.requestedById ?? (await create("users", { role: "team", team_role: "field" })).id
  const result = await generations.createPending({
    generation: new Generation({
      publicId: null,
      schoolId,
      kind,
      status: "pending",
      requestedById,
      followUpId: null,
      inputFingerprint: null,
      content: null,
      errorCode: null,
      model: null,
      inputTokens: null,
      outputTokens: null,
      durationMs: null,
      ...given,
    }),
  })
  if (!result.ok) throw new Error(result.code)
  return result.value.publicId ?? ""
}

export const completeGeneration = (publicId: string, content: string) => generations.complete({ publicId, content, ...USED })
export const failGeneration = (publicId: string, errorCode: "timeout" | "provider_error" | "invalid_response" = "timeout") =>
  generations.markFailed({ publicId, errorCode, durationMs: 10 })

export async function generation(publicId: string): Promise<Generation> {
  const found = await generations.findByPublicId({ publicId })
  if (!found) throw new Error(`génération absente : ${publicId}`)
  return found
}
export const allGenerations = () => db().selectFrom("crm_generations").selectAll().orderBy("id").execute()

export async function audioOf(publicId: string): Promise<Slot> {
  const { id } = await db().selectFrom("crm_generations").select("id").where("public_id", "=", publicId).executeTakeFirstOrThrow()
  return { recordType: "Orm::CrmGeneration", recordId: id, name: "audio" }
}
export async function attachAudio(publicId: string, contentType = "audio/webm"): Promise<void> {
  const data = new TextEncoder().encode("OCTETS")
  const file = await fileStore.createAndUpload({ data, filename: "dictation.webm", contentType, identify: false })
  await fileStore.attachBlob(await audioOf(publicId), file)
}
/** Les fichiers gardés, attachés ou non. */
export const blobs = () => db().selectFrom("active_storage_blobs").selectAll().execute()

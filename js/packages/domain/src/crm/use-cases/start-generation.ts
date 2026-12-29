import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { Generation, type GenerationKind } from "../entities/generation.ts"
import type { GenerationRepositoryPort } from "../ports/generation-repository-port.ts"

/**
 * Au-delà (5 s + 30 s de délais du fournisseur, plus la file), une génération « en attente » est orpheline : elle est fermée avant
 * toute nouvelle demande.
 */
export const STALE_AFTER_MS = 2 * 60_000

export type GenerationLogger = { error(message: string): void }

/** reused : la génération réaffichée n'a coûté aucun appel au modèle. */
export type RequestedGeneration = { readonly generation: Generation; readonly reused: boolean }

/** enqueue : false si la file refuse. */
export type GenerationDependencies = {
  generations: GenerationRepositoryPort
  enqueue: (publicId: string) => Promise<boolean>
  logger?: GenerationLogger | null
  clock?: Clock
}

type Draft = {
  schoolId: number
  kind: GenerationKind
  requestedById: number
  followUpId: number | null
  inputFingerprint: string | null
}

export const failStale = (
  generations: GenerationRepositoryPort,
  clock: Clock,
  key: { schoolId: number; kind: GenerationKind },
): Promise<number> => generations.failStale({ ...key, before: new Date(clock.now().getTime() - STALE_AFTER_MS) })

/** Crée la génération puis la confie à la file ; null si une autre du même type est déjà en cours pour l'école. → unavailable */
export const startGeneration = async (
  { generations, enqueue, logger }: Pick<GenerationDependencies, "generations" | "enqueue" | "logger">,
  draft: Draft,
): Promise<Result<Generation> | null> => {
  const created = await generations.createPending({
    generation: new Generation({
      ...draft,
      publicId: null,
      status: "pending",
      content: null,
      errorCode: null,
      model: null,
      inputTokens: null,
      outputTokens: null,
      durationMs: null,
    }),
  })
  if (!created.ok) return created.code === "conflict" ? null : created

  const publicId = created.value.publicId ?? ""
  if (await enqueue(publicId)) return created

  const failed = await generations.markFailed({ publicId, errorCode: "provider_error", durationMs: 0 })
  if (failed.ok) return failed

  // La file a refusé et la ligne n'a pas pu être fermée : elle reste « en attente » jusqu'à sa péremption ; ce n'est pas un succès.
  logger?.error(`[crm.generation] ${draft.kind} ${publicId} : file refusée, mark_failed impossible (error_code=provider_error)`)
  return failure("unavailable", { reason: ["provider_error"] })
}

/** Le chemin commun des trois demandes sur des faits : réutiliser la dernière réponse si rien n'a changé, sinon en demander une. */
export const requestGeneration = async (
  { clock, ...deps }: GenerationDependencies & { clock: Clock },
  request: { kind: GenerationKind; schoolId: number; followUpId: number | null; fingerprint: string; requestedById: number },
): Promise<Result<RequestedGeneration>> => {
  const { kind, schoolId, followUpId, fingerprint: inputFingerprint, requestedById } = request
  const { generations } = deps
  await failStale(generations, clock, { schoolId, kind })
  const done = await generations.latestDone({ schoolId, kind, inputFingerprint })
  if (done) return success({ generation: done, reused: true })

  const started = await startGeneration(deps, { schoolId, kind, requestedById, followUpId, inputFingerprint })
  if (started) return started.ok ? success({ generation: started.value, reused: false }) : started

  // Un autre clic est déjà en cours : on montre cette attente si elle porte sur le même sujet, sans seconde génération.
  const pending = await generations.pendingFor({ schoolId, kind })
  return pending?.followUpId === followUpId ? success({ generation: pending, reused: false }) : failure("conflict")
}

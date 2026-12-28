import type { Actor } from "../../identity/entities/actor.ts"
import { type Clock, systemClock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Generation } from "../entities/generation.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import type { GenerationRepositoryPort } from "../ports/generation-repository-port.ts"
import { failStale, type GenerationLogger, STALE_AFTER_MS, startGeneration } from "./start-generation.ts"

export type StoredAudioType = "audio/webm" | "audio/ogg" | "audio/mp4"
/** byteSize : la taille réelle du fichier reçu, null s'il n'y en a pas. */
export type ReceivedAudio = { readonly io: Uint8Array; readonly byteSize: number | null }
/** contentType : posé ici d'après les octets, jamais celui du navigateur. */
export type DictationUpload = ReceivedAudio & { readonly contentType: StoredAudioType }

type Dependencies = {
  generations: GenerationRepositoryPort
  schools: { findByPublicId(input: { publicId: string }): Promise<{ readonly id: number } | null> }
  policy: ManageCrmPolicy
  /** Le type MIME détecté par les octets. */
  typeOf: (io: Uint8Array) => string | null
  /** false si la pièce ou la file refuse. */
  enqueue: (publicId: string, upload: DictationUpload) => Promise<boolean>
  logger?: GenerationLogger | null
  clock?: Clock
}

const MAX_BYTES = 10 * 1024 * 1024
// Le type détecté par les octets → le type sous lequel la pièce est gardée (celui que lit le travail de génération).
const STORED_TYPES: ReadonlyMap<string | null, StoredAudioType> = new Map([
  ["audio/webm", "audio/webm"],
  ["video/webm", "audio/webm"],
  ["application/x-matroska", "audio/webm"],
  ["audio/ogg", "audio/ogg"],
  ["application/ogg", "audio/ogg"],
  ["video/ogg", "audio/ogg"],
  ["audio/mp4", "audio/mp4"],
  ["video/mp4", "audio/mp4"],
  ["audio/x-m4a", "audio/mp4"],
  ["audio/m4a", "audio/mp4"],
])

/** Une dictée : l'enregistrement est contrôlé, puis confié à la file pour en tirer un brouillon d'échange. */
export class SubmitDictation {
  static readonly STALE_AFTER_MS = STALE_AFTER_MS
  static readonly KIND = "dictation"
  static readonly MAX_BYTES = MAX_BYTES
  static readonly STORED_TYPES = STORED_TYPES
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden, not_found, invalid { audio: ["empty" | "too_large" | "unsupported_type"] }, conflict, unavailable (file refusée) */
  async call(input: { actor: Actor | null; schoolPublicId: string; audio: ReceivedAudio }): Promise<Result<{ generation: Generation }>> {
    const { actor, schoolPublicId, audio } = input
    const { generations, schools, policy, enqueue, logger = null, clock = systemClock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const school = await schools.findByPublicId({ publicId: schoolPublicId })
    if (school === null) return failure("not_found")
    const checked = this.#check(audio)
    if (!checked.ok) return checked

    const key = { schoolId: school.id, kind: SubmitDictation.KIND } as const
    await failStale(generations, clock, key)
    const started = await startGeneration(
      { generations, logger, enqueue: (publicId) => enqueue(publicId, checked.value) },
      { ...key, requestedById: allowed.value.userId, followUpId: null, inputFingerprint: null },
    )
    // Une dictée est déjà en cours pour cette école : le nouvel enregistrement n'est ni gardé ni envoyé.
    if (started === null) return failure("conflict")
    return started.ok ? success({ generation: started.value }) : started
  }

  /** La taille d'abord : rien n'est lu avant ce verdict. */
  #check(audio: ReceivedAudio): Result<DictationUpload> {
    const size = audio.byteSize ?? 0
    if (size <= 0) return failure("invalid", { audio: ["empty"] })
    if (size > MAX_BYTES) return failure("invalid", { audio: ["too_large"] })

    const contentType = STORED_TYPES.get(this.#deps.typeOf(audio.io))
    return contentType === undefined ? failure("invalid", { audio: ["unsupported_type"] }) : success({ ...audio, contentType })
  }
}

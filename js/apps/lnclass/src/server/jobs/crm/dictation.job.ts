import { DictationDraft } from "@lnclass/domain/crm/entities/dictation-draft"
import { DictationPrompt } from "@lnclass/domain/crm/entities/dictation-prompt"
import type { DictationUpload, StoredAudioType } from "@lnclass/domain/crm/use-cases/submit-dictation"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { config } from "#server/config.ts"
import { log } from "#server/http/log.ts"
import { fileStore, type Slot, type StoredFile } from "#server/infrastructure/shared/file-store.ts"
import { defineJob, enqueue } from "../runner.ts"
import { audioSlot, className, type GenerationPayload, type GenerationPlan, performGeneration } from "./generation.ts"

export const DICTATION = "crm/dictation"
const EXTENSIONS: Readonly<Record<StoredAudioType, string>> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4" }

/** L'enregistrement et une consigne fixe, sans aucune donnée de l'école → un brouillon structuré, ou à défaut la transcription. */
export const dictationPlan: GenerationPlan = {
  model: () => config().languageModels.modelAudio,
  maxTokens: 800,
  json: true,
  messages: async () => DictationPrompt.messages({ today: toCalendarDate(systemClock.now()) }),
  content: (text) => DictationDraft.parse(text).toContent(),
}

export default defineJob<GenerationPayload>({ name: DICTATION, perform: ({ publicId }) => performGeneration(dictationPlan, publicId) })

/**
 * Garde l'enregistrement (pièce privée de la génération, sous un nom fixe, jamais celui de la personne) puis met la tâche en file.
 * false, sans rien garder, si l'un ou l'autre échoue.
 */
export async function submitDictation(publicId: string, { io, contentType }: DictationUpload): Promise<boolean> {
  let slot: Slot | null = null
  let file: StoredFile | null = null
  try {
    slot = await audioSlot(publicId)
    if (!slot) throw new Error("génération absente")
    // « analyzed » : rien n'ouvre le fichier ensuite ; son type est celui lu dans les octets.
    file = await fileStore.createAndUpload({
      data: io,
      filename: `dictation.${EXTENSIONS[contentType]}`,
      contentType,
      identify: false,
      metadata: { analyzed: true },
    })
    await fileStore.attachBlob(slot, file)
    if (await enqueue(DICTATION, { publicId })) return true

    await fileStore.purge(slot)
    return false
  } catch (error) {
    log.error("crm_dictation_refused", { generation: publicId, error: className(error) })
    await discard(slot, file)
    return false
  }
}

/** Rien ne reste : la pièce attachée, et le fichier envoyé même si l'attache a échoué. */
async function discard(slot: Slot | null, file: StoredFile | null): Promise<void> {
  try {
    if (slot) await fileStore.purge(slot)
    if (file) await fileStore.purgeFile(file)
  } catch (error) {
    log.error("crm_dictation_not_purged", { blob: file?.key, error: className(error) })
  }
}

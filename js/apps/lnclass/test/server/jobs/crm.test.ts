import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { DictationDraft } from "@lnclass/domain/crm/entities/dictation-draft"
import type { GenerationKind } from "@lnclass/domain/crm/entities/generation"
import { success } from "@lnclass/domain/shared/result"
import { afterEach, describe, expect, it, vi } from "vitest"
import { config } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { fileStore } from "#server/infrastructure/shared/file-store.ts"
import briefingJob, { briefingPlan } from "#server/jobs/crm/briefing.job.ts"
import dictationJob, { dictationPlan, submitDictation } from "#server/jobs/crm/dictation.job.ts"
import staleJob from "#server/jobs/crm/fail-stale-generations.job.ts"
import { type GenerationPlan, performGeneration } from "#server/jobs/crm/generation.ts"
import whatsappJob, { whatsappDraftPlan } from "#server/jobs/crm/whatsapp-draft.job.ts"
import { setQueue } from "#server/jobs/runner.ts"
import {
  attachAudio,
  audioOf,
  blobs,
  completeGeneration,
  FakeLanguageModel,
  failGeneration,
  generation,
  pendingGeneration,
} from "../../crm/generation-support.ts"
import { classroom, followUp, pupil, teamMember } from "../../crm/queries/support.ts"
import { testDatabase, testStorage } from "../../crm/repositories/support.ts"

testDatabase()
testStorage()

const lines: Record<string, unknown>[] = []
const capture = () => captureLogs((line) => lines.push(JSON.parse(line) as Record<string, unknown>))
afterEach(() => {
  captureLogs(null)
  setQueue(null)
  vi.restoreAllMocks()
  lines.length = 0
})

const newSchool = () => create("schools", { name: "Lycée Classique d'Abidjan" })
const pending = async (kind: GenerationKind = "briefing") => pendingGeneration((await newSchool()).id, kind)
const attached = async (publicId: string) => (await fileStore.find(await audioOf(publicId))) !== null
const raising = (error: Error) => () => {
  throw error
}

describe("une génération", () => {
  const plan = (given: Partial<GenerationPlan> = {}): GenerationPlan => ({
    model: () => "fake/text",
    maxTokens: 200,
    messages: async () => [{ role: "user", content: "Dis bonjour" }],
    content: (text) => text,
    ...given,
  })
  const run = (publicId: string, languageModel: FakeLanguageModel, given?: Partial<GenerationPlan>) =>
    performGeneration(plan(given), publicId, { languageModel })

  it(
    "réussie : le texte, le modèle, les jetons et la durée",
    inRollback(async () => {
      const id = await pending()
      const model = new FakeLanguageModel("Bonjour")
      await run(id, model)
      expect(await generation(id)).toMatchObject({
        status: "done",
        content: "Bonjour",
        model: "fake/text",
        inputTokens: 7,
        outputTokens: 9,
        durationMs: 5,
      })
      expect(model.calls).toEqual([
        { messages: [{ role: "user", content: "Dis bonjour" }], model: "fake/text", maxTokens: 200, json: false, audio: null },
      ])
    }),
  )

  it(
    "chaque raison d'échec est gardée ; une raison inconnue est une panne du fournisseur",
    inRollback(async () => {
      for (const [reason, kept] of [
        ["not_configured", "not_configured"],
        ["timeout", "timeout"],
        ["provider_error", "provider_error"],
        ["invalid_response", "invalid_response"],
        ["something_else", "provider_error"],
      ] as const) {
        const id = await pending()
        await run(id, new FakeLanguageModel("").failWith(reason))
        const failed = await generation(id)
        expect(failed, reason).toMatchObject({ status: "failed", errorCode: kept })
        expect(Number.isInteger(failed.durationMs)).toBe(true)
      }
    }),
  )

  it(
    "un texte vide, ou que l'assistant ne sait pas lire, est une réponse inutilisable ; sans rien à générer, aucun appel",
    inRollback(async () => {
      const outcome = async (model: FakeLanguageModel, given?: Partial<GenerationPlan>) => {
        const id = await pending()
        await run(id, model, given)
        return (await generation(id)).errorCode
      }
      expect(await outcome(new FakeLanguageModel("   "))).toBe("invalid_response")
      expect(await outcome(new FakeLanguageModel("Bonjour"), { content: () => null })).toBe("invalid_response")
      const model = new FakeLanguageModel("Bonjour")
      expect(await outcome(model, { messages: async () => null })).toBe("invalid_response")
      expect(model.calls).toEqual([])
    }),
  )

  it(
    "un bug ferme la génération, laisse son message au journal sans le texte envoyé, et remonte à la file",
    inRollback(async () => {
      capture()
      const bugs: [FakeLanguageModel, Partial<GenerationPlan>][] = [
        [Object.assign(new FakeLanguageModel(""), { answer: raising(new RangeError("boom")) }), {}],
        [new FakeLanguageModel("x"), { messages: async () => raising(new RangeError("boom"))() }],
        [new FakeLanguageModel("x"), { content: raising(new RangeError("boom")) }],
      ]
      for (const [model, given] of bugs) {
        const id = await pending()
        await expect(run(id, model, given)).rejects.toThrow("boom")
        expect(await generation(id)).toMatchObject({ status: "failed", errorCode: "provider_error" })
        const line = lines.find(({ generation }) => generation === id)
        expect(line).toMatchObject({ level: "error", event: "crm_generation_failed" })
        expect(JSON.stringify(line)).toContain("boom")
      }
      expect(JSON.stringify(lines)).not.toContain("Dis bonjour")
    }),
  )

  it(
    "l'échec lui-même ne s'écrit pas : le journal le dit, l'erreur d'origine remonte",
    inRollback(async () => {
      capture()
      const id = await pending()
      vi.spyOn(GenerationRepository.prototype, "markFailed").mockRejectedValue(new TypeError("base coupée"))
      const model = Object.assign(new FakeLanguageModel(""), { answer: raising(new RangeError("origine")) })
      await expect(run(id, model)).rejects.toThrow("origine")
      expect(lines).toContainEqual(expect.objectContaining({ event: "crm_generation_not_closed", generation: id, error: "TypeError" }))
    }),
  )

  it(
    "finie ou inconnue, elle n'est pas refaite ; son audio s'efface quand même",
    inRollback(async () => {
      const id = await pending("dictation")
      await attachAudio(id)
      await completeGeneration(id, "Déjà")
      const model = new FakeLanguageModel("Bonjour")
      await run(id, model)
      await run("unknown-public", model)
      expect(model.calls).toEqual([])
      expect((await generation(id)).content).toBe("Déjà")
      expect(await attached(id)).toBe(false)
    }),
  )

  it(
    "une réponse arrivée après la fermeture est ignorée",
    inRollback(async () => {
      const id = await pending()
      const model = new FakeLanguageModel("")
      model.answer = async () => {
        await failGeneration(id, "timeout")
        return success({ text: "Tard", model: "m", inputTokens: 1, outputTokens: 1, durationMs: 1 })
      }
      await run(id, model)
      expect(await generation(id)).toMatchObject({ status: "failed", errorCode: "timeout", content: null })
    }),
  )

  it(
    "l'effacement raté de l'audio est journalisé et remonte, sans cacher l'erreur d'origine",
    inRollback(async () => {
      capture()
      vi.spyOn(fileStore, "purge").mockRejectedValue(new TypeError("disque"))
      const id = await pending("dictation")
      await expect(run(id, new FakeLanguageModel("Bonjour"))).rejects.toThrow("disque")
      expect((await generation(id)).status).toBe("done")
      expect(lines).toContainEqual(expect.objectContaining({ event: "crm_audio_not_purged", generation: id }))

      const other = await pending("dictation")
      const model = Object.assign(new FakeLanguageModel(""), { answer: raising(new RangeError("origine")) })
      await expect(run(other, model)).rejects.toThrow("origine")
      expect(lines).toContainEqual(expect.objectContaining({ event: "crm_audio_not_purged", generation: other }))
    }),
  )
})

describe("la fiche de briefing", () => {
  it(
    "les faits de l'école partent, sans aucun nom d'élève ; cinq lignes au plus reviennent",
    inRollback(async () => {
      const school = await newSchool()
      await pupil((await classroom(school)).id, { first_name: "Zébulon", last_name: "Quentarin" })
      const id = await pendingGeneration(school.id)
      const languageModel = new FakeLanguageModel("- Un\n- Deux\n- Trois\n- Quatre\n- Cinq\n- Six")
      await performGeneration(briefingPlan, id, { languageModel })
      expect(await generation(id)).toMatchObject({ status: "done", content: "Un\nDeux\nTrois\nQuatre\nCinq" })
      expect(languageModel.calls).toMatchObject([{ model: config().languageModels.modelText, maxTokens: 400, json: false }])
      expect(languageModel.sent).toContain("Lycée Classique d'Abidjan")
      expect(languageModel.sent).not.toMatch(/Zébulon|Quentarin/)
    }),
  )

  it(
    "CA-24 : un échec garde son code ; une réponse vide est un échec ; sans clé, la tâche se ferme proprement",
    inRollback(async () => {
      const outcome = async (languageModel: FakeLanguageModel) => {
        const id = await pending()
        await performGeneration(briefingPlan, id, { languageModel })
        return (await generation(id)).errorCode
      }
      expect(await outcome(new FakeLanguageModel("").failWith("timeout"))).toBe("timeout")
      expect(await outcome(new FakeLanguageModel("  \n "))).toBe("invalid_response")
      const id = await pending()
      capture()
      await briefingJob.perform({ publicId: id })
      expect(await generation(id)).toMatchObject({ status: "failed", errorCode: "not_configured" })
      expect(lines).toMatchObject([{ level: "warn", event: "crm_language_model", message: expect.stringContaining("not_configured") }])
    }),
  )
})

describe("le brouillon WhatsApp", () => {
  const world = async () => {
    const school = await newSchool()
    const { id } = await followUp(school.id, (await teamMember()).id, { reason: "Rappeler pour le devis" })
    return { school, next: () => pendingGeneration(school.id, "whatsapp_draft", { followUpId: id }) }
  }

  it(
    "la relance et l'école partent, sans nom d'élève ; la réponse est gardée, coupée à 600 caractères",
    inRollback(async () => {
      const { school, next } = await world()
      await pupil((await classroom(school)).id, { first_name: "Zébulon", last_name: "Quentarin" })
      const id = await next()
      const languageModel = new FakeLanguageModel("Bonjour, je reviens vers vous au sujet du devis.")
      await performGeneration(whatsappDraftPlan, id, { languageModel })
      expect(await generation(id)).toMatchObject({ status: "done", content: "Bonjour, je reviens vers vous au sujet du devis." })
      expect(languageModel.calls).toMatchObject([{ model: config().languageModels.modelText, maxTokens: 300, json: false }])
      expect(languageModel.sent).toContain("Lycée Classique d'Abidjan")
      expect(languageModel.sent).toContain("Rappeler pour le devis")
      expect(languageModel.sent).not.toMatch(/Zébulon|Quentarin/)

      const long = await next()
      await performGeneration(whatsappDraftPlan, long, { languageModel: new FakeLanguageModel("mot ".repeat(400)) })
      expect((await generation(long)).content?.length).toBeLessThanOrEqual(600)
    }),
  )

  it(
    "CA-24 : un échec garde son code ; une réponse vide est inutilisable ; sans clé, la tâche se ferme proprement",
    inRollback(async () => {
      const { next } = await world()
      const failed = await next()
      await performGeneration(whatsappDraftPlan, failed, { languageModel: new FakeLanguageModel("").failWith("timeout") })
      expect((await generation(failed)).errorCode).toBe("timeout")
      const empty = await next()
      await performGeneration(whatsappDraftPlan, empty, { languageModel: new FakeLanguageModel("  \n ") })
      expect((await generation(empty)).errorCode).toBe("invalid_response")
      const unset = await next()
      await whatsappJob.perform({ publicId: unset })
      expect((await generation(unset)).errorCode).toBe("not_configured")
    }),
  )
})

describe("la dictée", () => {
  const ANSWER = JSON.stringify({ kind: "visit", outcome: "positive", contact_name: "Mme Kouassi", note: "Visite.", follow_up_in_days: 7 })

  it(
    "l'audio et la consigne fixe partent, sans donnée de l'école ; un brouillon structuré revient, l'audio s'efface",
    inRollback(async () => {
      for (const [type, format] of [
        ["audio/webm", "webm"],
        ["audio/ogg", "ogg"],
        ["audio/mp4", "mp4"],
      ] as const) {
        const id = await pending("dictation")
        await attachAudio(id, type)
        const languageModel = new FakeLanguageModel(ANSWER)
        await performGeneration(dictationPlan, id, { languageModel })
        const done = await generation(id)
        expect(DictationDraft.fromContent(done.content)).toMatchObject({ structured: true, kind: "visit", followUpInDays: 7 })
        const [call] = languageModel.calls
        expect(call).toMatchObject({ model: config().languageModels.modelAudio, maxTokens: 800, json: true, audio: { format } })
        expect(new TextDecoder().decode(call?.audio?.data)).toBe("OCTETS")
        expect(languageModel.sent).not.toContain("Lycée Classique")
        expect(await attached(id)).toBe(false)
      }
    }),
  )

  it(
    "CA-27 : une réponse sans structure reste la transcription, dans la note",
    inRollback(async () => {
      const id = await pending("dictation")
      await attachAudio(id)
      await performGeneration(dictationPlan, id, { languageModel: new FakeLanguageModel("J'ai vu la directrice.") })
      expect(DictationDraft.fromContent((await generation(id)).content)).toMatchObject({
        structured: false,
        note: "J'ai vu la directrice.",
      })
    }),
  )

  it(
    "CA-25 : l'audio s'efface après un échec du modèle, une exception, ou sans clé",
    inRollback(async () => {
      const failed = await pending("dictation")
      await attachAudio(failed)
      await performGeneration(dictationPlan, failed, { languageModel: new FakeLanguageModel("").failWith("timeout") })
      expect((await generation(failed)).errorCode).toBe("timeout")

      const broken = await pending("dictation")
      await attachAudio(broken)
      const languageModel = Object.assign(new FakeLanguageModel(""), { answer: raising(new Error("connexion coupée")) })
      await expect(performGeneration(dictationPlan, broken, { languageModel })).rejects.toThrow("connexion coupée")
      expect((await generation(broken)).errorCode).toBe("provider_error")

      const unset = await pending("dictation")
      await attachAudio(unset)
      await dictationJob.perform({ publicId: unset })
      expect((await generation(unset)).errorCode).toBe("not_configured")
      for (const id of [failed, broken, unset]) expect(await attached(id)).toBe(false)
    }),
  )

  describe("l'envoi", () => {
    const ogg = { io: new TextEncoder().encode("OggS-bytes"), byteSize: 10, contentType: "audio/ogg" } as const

    it(
      "l'enregistrement est gardé sous un nom fixe, marqué analysé, puis la tâche part",
      inRollback(async () => {
        const enqueued: unknown[] = []
        setQueue({
          enqueue: async (name, payload) => {
            enqueued.push([name, payload])
            return true
          },
        })
        const publicId = await pending("dictation")
        expect(await submitDictation(publicId, ogg)).toBe(true)
        expect(enqueued).toEqual([["crm/dictation", { publicId }]])
        const file = await fileStore.read(await audioOf(publicId))
        expect(file).toMatchObject({ contentType: "audio/ogg", filename: "dictation.ogg" })
        expect(new TextDecoder().decode(file?.data)).toBe("OggS-bytes")
        const [blob] = await blobs()
        expect(JSON.parse(blob?.metadata ?? "{}")).toMatchObject({ analyzed: true })
      }),
    )

    it(
      "la file refuse ou tombe, la génération est inconnue : non, et rien n'est gardé",
      inRollback(async () => {
        capture()
        const publicId = await pending("dictation")
        setQueue({ enqueue: async () => false })
        expect(await submitDictation(publicId, ogg)).toBe(false)
        setQueue({ enqueue: async () => Promise.reject(new TypeError("file coupée")) })
        expect(await submitDictation(publicId, ogg)).toBe(false)
        expect(await submitDictation("inconnue", ogg)).toBe(false)
        expect(await attached(publicId)).toBe(false)
        expect(await blobs()).toEqual([])
        expect(lines).toContainEqual(expect.objectContaining({ event: "crm_dictation_refused", generation: publicId, error: "TypeError" }))
      }),
    )

    it(
      "l'attache échoue : le fichier envoyé est effacé ; s'il ne s'efface pas, le journal garde sa clé",
      inRollback(async () => {
        capture()
        const publicId = await pending("dictation")
        const attach = vi.spyOn(fileStore, "attachBlob").mockRejectedValue(new TypeError("disque plein"))
        expect(await submitDictation(publicId, ogg)).toBe(false)
        expect(await blobs()).toEqual([])

        attach.mockClear()
        vi.spyOn(fileStore, "purgeFile").mockRejectedValue(new TypeError("stockage coupé"))
        expect(await submitDictation(publicId, ogg)).toBe(false)
        const [blob] = await blobs()
        expect(lines).toContainEqual(expect.objectContaining({ event: "crm_dictation_not_purged", blob: blob?.key }))
      }),
    )
  })
})

describe("les générations restées en attente", () => {
  it(
    "toutes les 15 minutes : de toutes les écoles et de tous les types, fermées, leur audio effacé ; les récentes restent",
    inRollback(async () => {
      capture()
      expect(staleJob).toMatchObject({ name: "crm/fail_stale_generations", cron: "*/15 * * * *" })
      const recent = await pending("pedagogy_report")
      await staleJob.perform({})
      expect(lines).toEqual([])

      const [dictation, briefing] = [await pending("dictation"), await pending()]
      await attachAudio(dictation)
      await db()
        .updateTable("crm_generations")
        .set({ created_at: new Date(Date.now() - 10 * 60_000) })
        .where("public_id", "in", [dictation, briefing])
        .execute()
      await staleJob.perform({})
      expect(await generation(dictation)).toMatchObject({ status: "failed", errorCode: "timeout" })
      expect((await generation(briefing)).status).toBe("failed")
      expect((await generation(recent)).status).toBe("pending")
      expect(await attached(dictation)).toBe(false)
      expect(lines).toMatchObject([{ level: "warn", event: "crm_generations_stale", closed: 2 }])
    }),
  )
})

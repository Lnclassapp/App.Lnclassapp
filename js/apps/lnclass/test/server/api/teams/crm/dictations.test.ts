import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { create, inRollback } from "@lnclass/db/testing"
import { DictationDraft } from "@lnclass/domain/crm/entities/dictation-draft"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { DictationReply, NewDictationModel } from "#contracts/teams/crm/dictations.ts"
import dictations from "#server/api/teams/crm/dictations.routes.ts"
import { REQUEST_HEADER } from "#server/http/protection.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { fileStore } from "#server/infrastructure/shared/file-store.ts"
import dictationJob, { dictationPlan } from "#server/jobs/crm/dictation.job.ts"
import { type GenerationPayload, performGeneration } from "#server/jobs/crm/generation.ts"
import { defineJob, InlineQueue, setQueue } from "#server/jobs/runner.ts"
import {
  allGenerations,
  audioOf,
  blobs,
  completeGeneration,
  FakeLanguageModel,
  pendingGeneration,
} from "../../../../crm/generation-support.ts"
import { contact } from "../../../../crm/queries/support.ts"
import { rows, testStorage } from "../../../../crm/repositories/support.ts"
import { expectRights, signInAs, testApp, upload, withDatabase } from "../../../../support/index.ts"
import { modelOf, teamOnly } from "../taxonomy-support.ts"

withDatabase()
testStorage()
const app = testApp(dictations)

const AUDIO = join(import.meta.dirname, "../../../../../../../../test/fixtures/files/audio")
const fixture = (name: string) => readFile(join(AUDIO, name))
const WEBM = Buffer.concat([Buffer.from("1A45DFA39F4286", "hex"), Buffer.from("webm"), Buffer.alloc(200)])
const MIB = 1024 * 1024
const UNSUPPORTED = /format non pris en charge \(3 min, 10 Mo, webm\/ogg\/mp4\)/
const ANSWER = JSON.stringify({
  kind: "call",
  outcome: "positive",
  contact_name: "Mme Kouassi",
  next_step: "Envoyer la plaquette",
  note: "Directrice intéressée <script>alert(1)</script>",
  follow_up_in_days: 5,
})

let enqueued: string[]
beforeEach(() => {
  enqueued = []
  setQueue({
    enqueue: async (name) => {
      enqueued.push(name)
      return true
    },
  })
})
afterEach(() => {
  setQueue(null)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const recording = (bytes: Uint8Array = WEBM, type = "audio/webm", name = "dictation.webm") => upload({}, { audio: { bytes, name, type } })

async function world() {
  const school = await create("schools")
  const field = await signInAs("team", { team_role: "field" })
  const path = `/api/teams/schools/${school.public_id}/dictation` as const
  return { school, field, path, send: (form: FormData = recording()) => field.post<DictationReply>(path, form) }
}
const noTrace = async () => {
  expect(await allGenerations()).toEqual([])
  expect(await blobs()).toEqual([])
  expect(enqueued).toEqual([])
}
const errorOf = (reply: { json: unknown }) => (reply.json as { errors: { audio: string[] } }).errors.audio[0]
const storedType = async (publicId: string | undefined) => (await fileStore.find(await audioOf(publicId ?? "")))?.contentType

describe("envoyer l'enregistrement", () => {
  it(
    "CA-25 : gardé en privé, l'assistant l'attend, aucun échange n'est noté",
    inRollback(async () => {
      const { school, field, send } = await world()
      const { status, json } = await send()
      expect(status).toBe(200)
      expect(json.generation).toEqual({
        publicId: expect.any(String) as string,
        kind: "dictation",
        status: "pending",
        errorCode: null,
        retryHref: `/teams/schools/${school.public_id}/dictation`,
        ready: null,
      })
      expect(enqueued).toEqual(["crm/dictation"])
      expect(await allGenerations()).toMatchObject([{ kind: "dictation", requested_by_id: field.user.id, school_id: school.id }])
      const file = await fileStore.read(await audioOf(json.generation?.publicId ?? ""))
      expect(file?.contentType).toBe("audio/webm")
      expect(Buffer.from(file?.data ?? []).equals(WEBM)).toBe(true)
      expect(await rows("crm_interactions")).toEqual([])
    }),
  )

  it(
    "le type vient des octets, ni du nom ni de l'annonce : webm, ogg et mp4 passent",
    inRollback(async () => {
      for (const [bytes, announced, name, kept] of [
        [WEBM, "audio/wav", "voix.wav", "audio/webm"],
        [await fixture("enregistrement.ogg"), "application/octet-stream", "e.bin", "audio/ogg"],
        [await fixture("marque-m4a.m4a"), "text/plain", "m.txt", "audio/mp4"],
        [await fixture("marque-isom.m4a"), "audio/mp4", "m.m4a", "audio/mp4"],
        [await fixture("marque-mp42.m4a"), "audio/mp4", "m.m4a", "audio/mp4"],
      ] as const) {
        const { send } = await world()
        const { status, json } = await send(recording(bytes, announced, name))
        expect(status, name).toBe(200)
        expect(await storedType(json.generation?.publicId)).toBe(kept)
      }
    }),
  )

  it(
    "CA-26 : un wav, même annoncé webm, est refusé : ni génération, ni fichier, ni tâche",
    inRollback(async () => {
      const { send } = await world()
      const wav = await fixture("enregistrement.wav")
      for (const type of ["audio/wav", "audio/webm"]) {
        const reply = await send(recording(wav, type, "enregistrement.wav"))
        expect(reply.status).toBe(422)
        expect(errorOf(reply)).toMatch(UNSUPPORTED)
      }
      await noTrace()
    }),
  )

  it(
    "CA-26 : plus de 11 Mo annoncés, ou plus de 10 Mo reçus : 422, rien n'est gardé",
    inRollback(async () => {
      const { field, path, send } = await world()
      const announced = await field.post(path, recording(), { headers: { "Content-Length": String(12 * MIB) } })
      expect(announced.status).toBe(422)
      expect(errorOf(announced)).toMatch(UNSUPPORTED)
      const heavy = await send(recording(Buffer.concat([WEBM, Buffer.alloc(10 * MIB + 4096)])))
      expect(heavy.status).toBe(422)
      expect(errorOf(heavy)).toMatch(UNSUPPORTED)
      await noTrace()
    }),
  )

  it(
    "un corps en morceaux, sans longueur annoncée, est compté pendant la lecture : 422 après 11 Mo, pas après 40",
    inRollback(async () => {
      const { field, path } = await world()
      let sent = 0
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent >= 40 * MIB) return controller.close()
          controller.enqueue(new Uint8Array(MIB))
          sent += MIB
        },
      })
      const headers = {
        "Content-Type": "multipart/form-data; boundary=x",
        "Sec-Fetch-Site": "same-origin",
        [REQUEST_HEADER]: "1",
        Cookie: [...field.cookies].map(([name, raw]) => `${name}=${raw}`).join("; "),
      }
      const response = await (await app).request(path, { method: "POST", body, headers, duplex: "half" } as RequestInit)
      expect(response.status).toBe(422)
      expect(errorOf({ json: await response.json() })).toMatch(UNSUPPORTED)
      expect(sent).toBeLessThan(15 * MIB)
      await noTrace()
    }),
  )

  it(
    "un fichier vide ou du texte à sa place : 422 ; aucun champ : l'enregistreur revient, sans message",
    inRollback(async () => {
      const { field, path, send } = await world()
      const empty = await send(recording(new Uint8Array()))
      expect(empty.status).toBe(422)
      expect(errorOf(empty)).toContain("Aucun enregistrement reçu")
      expect((await send(upload({ audio: "pas un fichier" }))).status).toBe(422)
      expect(await field.post(path)).toMatchObject({ status: 200, json: { generation: null } })
      expect(await send(upload({ autre: "x" }))).toMatchObject({ status: 200, json: { generation: null } })
      await noTrace()
    }),
  )

  it(
    "une seconde dictée pendant la première : 409, son audio n'est pas gardé",
    inRollback(async () => {
      const { send } = await world()
      await send()
      const second = await send()
      expect(second.status).toBe(409)
      expect(errorOf(second)).toContain("déjà en cours")
      expect(await allGenerations()).toHaveLength(1)
      expect(await blobs()).toHaveLength(1)
    }),
  )

  it(
    "la file refuse et l'échec ne s'écrit pas : 503, l'assistant est indisponible",
    inRollback(async () => {
      const { send } = await world()
      setQueue({ enqueue: async () => false })
      vi.spyOn(GenerationRepository.prototype, "markFailed").mockResolvedValue({ ok: false, code: "not_found", errors: {} })
      const reply = await send()
      expect(reply.status).toBe(503)
      expect(errorOf(reply)).toContain("L'assistant est indisponible")
      expect(await blobs()).toEqual([])
    }),
  )

  it(
    "CA-25 : la dictée écoutée mène au formulaire pré-rempli ; l'audio est effacé, en échec aussi",
    inRollback(async () => {
      const listen = (languageModel: FakeLanguageModel) =>
        setQueue(
          new InlineQueue([
            defineJob<GenerationPayload>({
              name: dictationJob.name,
              perform: ({ publicId }) => performGeneration(dictationPlan, publicId, { languageModel }),
            }),
          ]),
        )
      const first = await world()
      const model = new FakeLanguageModel(ANSWER)
      listen(model)
      const { json } = await first.send()
      const publicId = json.generation?.publicId
      expect(json.generation).toMatchObject({
        status: "done",
        ready: { prefillPath: `/teams/schools/${first.school.public_id}/dictation/new?generation=${publicId}` },
      })
      expect(model.calls[0]?.audio?.format).toBe("webm")
      expect(await rows("crm_interactions")).toEqual([])
      expect(await blobs()).toEqual([])

      const second = await world()
      listen(new FakeLanguageModel("").failWith("timeout"))
      expect((await second.send()).json.generation).toMatchObject({
        status: "failed",
        errorCode: "timeout",
        retryHref: `/teams/schools/${second.school.public_id}/dictation`,
      })
      expect(await blobs()).toEqual([])

      const third = await world()
      setQueue(new InlineQueue([dictationJob]))
      expect((await third.send()).json.generation).toMatchObject({ status: "failed", errorCode: "not_configured" })
      expect(await blobs()).toEqual([])
    }),
  )
})

describe("la modale et le formulaire pré-rempli", () => {
  const finished = async (schoolId: number, answer: string) => {
    const publicId = await pendingGeneration(schoolId, "dictation")
    await completeGeneration(publicId, DictationDraft.parse(answer).toContent())
    return publicId
  }

  it(
    "sans dictée, l'enregistreur seul",
    inRollback(async () => {
      const { school, field, path } = await world()
      expect(await modelOf(field, `${path}/new`)).toEqual({ schoolPublicId: school.public_id, prefill: null })
      expect(await modelOf(field, `${path}/new?generation=`)).toEqual({ schoolPublicId: school.public_id, prefill: null })
    }),
  )

  it(
    "CA-25 : la dictée remplit « Noter un échange », avec sa source et les contacts de l'école ; rien n'est noté",
    inRollback(async () => {
      vi.useFakeTimers({ now: new Date("2026-11-18T09:30:45Z"), toFake: ["Date"] })
      const { school, field, path } = await world()
      const publicId = await finished(school.id, ANSWER)
      const person = await contact(school.id, "Mme Kouassi", "director")
      await contact(school.id, "Parti", "director", { archived_at: new Date() })
      expect(await modelOf<NewDictationModel>(field, `${path}/new?generation=${publicId}`)).toEqual({
        schoolPublicId: school.public_id,
        prefill: {
          generationPublicId: publicId,
          structured: true,
          form: {
            schoolPublicId: school.public_id,
            values: {
              source: "dictation",
              kind: "call",
              outcome: "positive",
              contact_name: "Mme Kouassi",
              contact_public_id: null,
              next_step: "Envoyer la plaquette",
              note: "Directrice intéressée <script>alert(1)</script>",
              occurred_at: "2026-11-18T09:30",
              create_follow_up: true,
              follow_up_due_on: "2026-11-23",
            },
            contacts: [{ publicId: person.public_id, name: "Mme Kouassi" }],
          },
        },
      })
      expect(await rows("crm_interactions")).toEqual([])
    }),
  )

  it(
    "CA-27 : une réponse sans structure ne remplit que la note ; la relance reste à trois jours, non cochée",
    inRollback(async () => {
      vi.useFakeTimers({ now: new Date("2026-11-18T09:30:45Z"), toFake: ["Date"] })
      const { school, field, path } = await world()
      const publicId = await finished(school.id, "J'ai vu la directrice, démo prévue.")
      const { prefill } = await modelOf<NewDictationModel>(field, `${path}/new?generation=${publicId}`)
      expect(prefill?.structured).toBe(false)
      expect(prefill?.form.values).toMatchObject({
        kind: null,
        outcome: null,
        note: "J'ai vu la directrice, démo prévue.",
        create_follow_up: false,
        follow_up_due_on: "2026-11-21",
      })
    }),
  )

  it(
    "la dictée d'une autre école, en attente, d'un autre type ou inconnue : 404",
    inRollback(async () => {
      const { school, field, path } = await world()
      const other = await finished((await create("schools")).id, "{}")
      const pending = await pendingGeneration(school.id, "dictation")
      const briefing = await pendingGeneration(school.id, "briefing")
      await completeGeneration(briefing, "x")
      for (const id of [other, pending, briefing, "inconnue"])
        expect((await field.get(`${path}/new?generation=${id}`)).status, id).toBe(404)
    }),
  )

  it(
    "CA-01 : admin et field seuls ; une école inconnue : 404 ; rien n'est gardé",
    inRollback(async () => {
      const { field, path } = await world()
      const content = await signInAs("team", { team_role: "content" })
      expect((await content.get(`${path}/new`)).status).toBe(403)
      expect((await content.post(path, recording())).status).toBe(403)
      expect((await field.get("/api/teams/schools/inconnue/dictation/new")).status).toBe(404)
      expect((await field.post("/api/teams/schools/inconnue/dictation", recording())).status).toBe(404)
      await noTrace()
      await expectRights(`GET ${path}/new`, teamOnly(200))
      await expectRights(`POST ${path}`, teamOnly(200), { body: recording() })
    }),
  )
})

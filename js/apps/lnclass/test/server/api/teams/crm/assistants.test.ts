import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { type GenerationKind, Generation as GenerationRecord } from "@lnclass/domain/crm/entities/generation"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { AssistantsModel } from "#contracts/teams/crm/assistants.ts"
import type { BriefingReply } from "#contracts/teams/crm/briefings.ts"
import type { GenerationModel } from "#contracts/teams/crm/generations.ts"
import type { NewWhatsappDraftModel, WhatsappDraftReply } from "#contracts/teams/crm/whatsapp-drafts.ts"
import assistants from "#server/api/teams/crm/assistants.routes.ts"
import briefings from "#server/api/teams/crm/briefings.routes.ts"
import generations from "#server/api/teams/crm/generations.routes.ts"
import whatsappDrafts from "#server/api/teams/crm/whatsapp-drafts.routes.ts"
import { config, configure } from "#server/config.ts"
import { WhatsappDraftInputsQuery } from "#server/infrastructure/crm/queries/whatsapp-draft-inputs-query.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import briefingJob from "#server/jobs/crm/briefing.job.ts"
import whatsappJob from "#server/jobs/crm/whatsapp-draft.job.ts"
import { InlineQueue, setQueue } from "#server/jobs/runner.ts"
import { allGenerations, completeGeneration, failGeneration, pendingGeneration } from "../../../../crm/generation-support.ts"
import { contact, followUp } from "../../../../crm/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { modelOf, teamOnly } from "../taxonomy-support.ts"

withDatabase()
testApp([assistants, briefings, generations, whatsappDrafts])

let enqueued: { name: string; payload: unknown }[]
const setKey = (apiKey: string | null) => configure({ ...config(), languageModels: { ...config().languageModels, apiKey } })
beforeEach(() => {
  enqueued = []
  setQueue({
    enqueue: async (name, payload) => {
      enqueued.push({ name, payload })
      return true
    },
  })
})
afterEach(() => {
  configure(null)
  setQueue(null)
  vi.restoreAllMocks()
})

const FIELD = { team_role: "field" } as const
const contentMember = () => signInAs("team", { team_role: "content" })
/** La file refuse, et l'échec ne peut pas s'écrire. */
const refuseAll = () => {
  setQueue({ enqueue: async () => false })
  vi.spyOn(GenerationRepository.prototype, "markFailed").mockResolvedValue({ ok: false, code: "not_found", errors: {} })
}

describe("la carte « Assistants »", () => {
  it(
    "CA-23 : configurée ou non, sans jamais donner la clé",
    inRollback(async () => {
      const school = await create("schools")
      const field = await signInAs("team", FIELD)
      const path = `/api/teams/schools/${school.public_id}/assistant` as const
      setKey(null)
      expect(await modelOf<AssistantsModel>(field, path)).toEqual({ schoolPublicId: school.public_id, configured: false })
      setKey("sk-test")
      const reply = await field.get(path)
      expect(reply.json).toEqual({ schoolPublicId: school.public_id, configured: true })
      expect(reply.text).not.toContain("sk-test")

      expect((await field.get("/api/teams/schools/unknown-public/assistant")).status).toBe(404)
      await expectRights(`GET ${path}`, teamOnly(200))
      expect((await (await contentMember()).get(path)).status).toBe(403)
    }),
  )
})

describe("« Préparer l'appel »", () => {
  const world = async () => {
    const school = await create("schools")
    const field = await signInAs("team", FIELD)
    const path = `/api/teams/schools/${school.public_id}/briefing` as const
    return { school, field, path, ask: async () => (await field.post<BriefingReply>(path)).json.generation }
  }

  it(
    "une génération en attente, la tâche en file ; un second clic montre la même attente",
    inRollback(async () => {
      const { school, ask } = await world()
      const generation = await ask()
      expect(generation).toEqual({
        publicId: expect.any(String) as string,
        kind: "briefing",
        status: "pending",
        errorCode: null,
        retryHref: `/teams/schools/${school.public_id}/briefing`,
        ready: null,
      })
      expect(enqueued).toEqual([{ name: "crm/briefing", payload: { publicId: generation.publicId } }])
      expect((await ask()).publicId).toBe(generation.publicId)
      expect(enqueued).toHaveLength(1)
    }),
  )

  it(
    "CA-22 : rien n'a changé : la dernière fiche revient, sans nouvel appel",
    inRollback(async () => {
      const { ask } = await world()
      const { publicId } = await ask()
      await completeGeneration(publicId, "<b>Un</b>\n\n Deux ")
      const again = await ask()
      expect(again).toMatchObject({ publicId, status: "done", ready: { lines: ["<b>Un</b>", "Deux"] } })
      expect(enqueued).toHaveLength(1)
    }),
  )

  it(
    "CA-24 : sans clé, la tâche échoue et « Réessayer » mène à la même adresse",
    inRollback(async () => {
      const { school, ask } = await world()
      setKey(null)
      setQueue(new InlineQueue([briefingJob]))
      expect(await ask()).toMatchObject({
        status: "failed",
        errorCode: "not_configured",
        retryHref: `/teams/schools/${school.public_id}/briefing`,
      })
    }),
  )

  it(
    "une course perdue : 409 et son message ; tout autre échec : 503",
    inRollback(async () => {
      const { field, path } = await world()
      vi.spyOn(GenerationRepository.prototype, "createPending").mockResolvedValueOnce({ ok: false, code: "conflict", errors: {} })
      const busy = await field.post(path)
      expect(busy).toMatchObject({
        status: 409,
        json: { errors: { base: ["Une préparation est déjà en cours, réessayez dans un instant."] } },
      })
      refuseAll()
      const down = await field.post(path)
      expect(down.status).toBe(503)
      expect(down.text).toContain("L'assistant est indisponible")
    }),
  )

  it(
    "admin et field seuls ; une école inconnue : 404 ; rien n'est mis en file",
    inRollback(async () => {
      const { field, path } = await world()
      expect((await (await contentMember()).post(path)).status).toBe(403)
      expect((await field.post("/api/teams/schools/unknown-public/briefing")).status).toBe(404)
      await expectRights(`POST ${path}`, { visitor: 401, student: 403, teacher: 403, school_admin: 403 })
      expect(enqueued).toEqual([])
      expect(await allGenerations()).toEqual([])
      await expectRights(`POST ${path}`, { team: 200 })
    }),
  )
})

describe("l'état d'une génération", () => {
  const world = async () => {
    const school = await create("schools")
    const field = await signInAs("team", FIELD)
    const start = (kind: GenerationKind) => pendingGeneration(school.id, kind, { requestedById: field.user.id })
    const show = (publicId: string) => modelOf<GenerationModel>(field, `/api/teams/generations/${publicId}`)
    return { school, field, start, show, path: `/teams/schools/${school.public_id}` }
  }

  it(
    "chaque type a son adresse de « Réessayer », en attente comme en échec, avec le code de l'échec",
    inRollback(async () => {
      const { start, show, path } = await world()
      const retries = {
        briefing: `${path}/briefing`,
        dictation: `${path}/dictation`,
        pedagogy_report: `${path}/pedagogy-reports`,
        // Aucune relance liée : rien à relancer.
        whatsapp_draft: null,
      }
      expect(Object.keys(retries).sort()).toEqual([...GenerationRecord.KINDS].sort())
      for (const kind of GenerationRecord.KINDS) {
        const publicId = await start(kind)
        const shown = { publicId, kind, errorCode: null, retryHref: retries[kind], ready: null }
        expect(await show(publicId)).toEqual({ ...shown, status: "pending" })
        await failGeneration(publicId, "timeout")
        expect(await show(publicId)).toEqual({ ...shown, status: "failed", errorCode: "timeout" })
      }
    }),
  )

  it(
    "prête : ce que son écran montre, sans rien d'interne",
    inRollback(async () => {
      const { start, show, path } = await world()
      const done = async (kind: GenerationKind, content: string) => {
        const publicId = await start(kind)
        await completeGeneration(publicId, content)
        const model = await show(publicId)
        expect(Object.keys(model).sort()).toEqual(["errorCode", "kind", "publicId", "ready", "retryHref", "status"])
        return { publicId, ready: model.ready }
      }
      expect((await done("briefing", "- Un\n\n- Deux\n3\n4\n5\n6")).ready).toEqual({
        lines: ["- Un", "- Deux", "3", "4", "5"],
        createdAt: expect.stringMatching(/^\d{4}-.+Z$/) as string,
      })
      expect((await done("pedagogy_report", "<b>Bon</b>\nDeuxième ligne")).ready).toEqual({ lines: ["<b>Bon</b>", "Deuxième ligne"] })
      const dictation = await done("dictation", "{}")
      expect(dictation.ready).toEqual({ prefillPath: `${path}/dictation/new?generation=${dictation.publicId}` })
    }),
  )

  it(
    "une école introuvable : l'état se montre encore, sans rien à relancer",
    inRollback(async () => {
      const { start, show } = await world()
      const publicId = await start("briefing")
      vi.spyOn(SchoolRepository.prototype, "findById").mockResolvedValue(null)
      expect(await show(publicId)).toMatchObject({ publicId, retryHref: null })
    }),
  )

  it(
    "inconnue : 404 ; admin et field seuls",
    inRollback(async () => {
      const { field, start } = await world()
      const path = `/api/teams/generations/${await start("briefing")}` as const
      expect((await field.get("/api/teams/generations/unknown-public")).status).toBe(404)
      expect((await (await contentMember()).get(path)).status).toBe(403)
      await expectRights(`GET ${path}`, teamOnly(200))
    }),
  )
})

describe("« Message de relance »", () => {
  const world = async () => {
    const school = await create("schools", { name: "Lycée Classique" })
    const field = await signInAs("team", FIELD)
    const relance = (reason: string) => followUp(school.id, field.user.id, { reason, created_by_id: field.user.id })
    const record = await relance("Rappeler pour le devis")
    const pathOf = ({ public_id }: { public_id: string }) => `/api/teams/follow-ups/${public_id}/whatsapp-draft` as const
    const ask = async (of = record) => (await field.post<WhatsappDraftReply>(pathOf(of))).json
    const started = async (of = record) => {
      const reply = await ask(of)
      if (!("generation" in reply)) throw new Error(reply.refusal)
      return reply.generation
    }
    return { school, field, relance, record, pathOf, ask, started }
  }

  it(
    "la modale : la relance, et si l'assistant est configuré",
    inRollback(async () => {
      const { field, record, pathOf } = await world()
      const model = () => modelOf<NewWhatsappDraftModel>(field, `${pathOf(record)}/new`)
      setKey("test-key")
      expect(await model()).toEqual({ followUpPublicId: record.public_id, reason: "Rappeler pour le devis", configured: true })
      setKey(null)
      expect((await model()).configured).toBe(false)
    }),
  )

  it(
    "CA-28 : la demande est mise en file, liée à la relance ; prête, elle porte le texte et les contacts qui ont un numéro",
    inRollback(async () => {
      const { school, record, started } = await world()
      const { id: firstId } = await contact(school.id, "Awa Koné", "director", { phone: "0701020304" })
      await create("crm_contacts", { school_id: school.id, full_name: "Sans numéro", position: "director", phone: null })
      await contact(school.id, "Parti", "director", { phone: "0701020305", archived_at: new Date() })
      const generation = await started()
      expect(generation).toMatchObject({
        kind: "whatsapp_draft",
        status: "pending",
        retryHref: `/teams/follow-ups/${record.public_id}/whatsapp-draft`,
      })
      expect(enqueued).toEqual([{ name: "crm/whatsapp_draft", payload: { publicId: generation.publicId } }])
      expect(await allGenerations()).toMatchObject([{ follow_up_id: record.id }])

      await completeGeneration(generation.publicId, "Bonjour & bienvenue <b>à tous</b>")
      const text = "Bonjour & bienvenue <b>à tous</b>"
      expect((await started()).ready).toEqual({ text, recipients: [{ name: "Awa Koné", phone: "0701020304" }] })
      expect(enqueued).toHaveLength(1)
      await db().deleteFrom("crm_contacts").where("id", "=", firstId).execute()
      expect((await started()).ready).toEqual({ text, recipients: [] })
    }),
  )

  it(
    "CA-24 : sans clé, la tâche échoue et « Réessayer » porte la relance",
    inRollback(async () => {
      const { record, started } = await world()
      setKey(null)
      setQueue(new InlineQueue([whatsappJob]))
      expect(await started()).toMatchObject({
        status: "failed",
        errorCode: "not_configured",
        retryHref: `/teams/follow-ups/${record.public_id}/whatsapp-draft`,
      })
    }),
  )

  it(
    "un brouillon en cours pour une autre relance de l'école n'est pas doublé ; la file refusée est « indisponible », pas « en cours »",
    inRollback(async () => {
      const { relance, ask } = await world()
      await ask(await relance("Autre"))
      expect(await ask()).toEqual({ refusal: "busy" })
      expect(enqueued).toHaveLength(1)
      const other = await world()
      refuseAll()
      expect(await other.ask()).toEqual({ refusal: "unavailable" })
    }),
  )

  it(
    "relance inconnue, faite ou disparue entre-temps : 404 ; admin et field seuls ; rien n'est créé",
    inRollback(async () => {
      const { field, record, relance, pathOf } = await world()
      const statuses = async (path: string) => [(await field.get(`${path}/new`)).status, (await field.post(path)).status]
      expect(await statuses(pathOf({ public_id: "unknown" }))).toEqual([404, 404])
      const done = await relance("Faite")
      await db()
        .updateTable("crm_follow_ups")
        .set({ status: "done", done_at: new Date(), done_by_id: field.user.id })
        .where("id", "=", done.id)
        .execute()
      expect(await statuses(pathOf(done))).toEqual([404, 404])
      vi.spyOn(WhatsappDraftInputsQuery.prototype, "call").mockResolvedValueOnce(null)
      expect((await field.post(pathOf(record))).status).toBe(404)

      const content = await contentMember()
      expect((await content.get(`${pathOf(record)}/new`)).status).toBe(403)
      expect((await content.post(pathOf(record))).status).toBe(403)
      expect(await allGenerations()).toEqual([])
      expect(enqueued).toEqual([])
      await expectRights(`GET ${pathOf(record)}/new`, teamOnly(200))
      await expectRights(`POST ${pathOf(record)}`, teamOnly(200))
    }),
  )
})

import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Generation, type GenerationFields } from "@lnclass/domain/crm/entities/generation"
import { expect, test } from "vitest"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { fileStore } from "#server/infrastructure/shared/file-store.ts"
import { race, rows, testDatabase, testStorage } from "./support.ts"

testDatabase()
testStorage()
const generations = new GenerationRepository()
const FINGERPRINT = "a".repeat(64)
const USED = { model: "fake/model", inputTokens: 10, outputTokens: 20, durationMs: 1200 }
const minutesAgo = (minutes: number): Date => new Date(Date.now() - minutes * 60_000)

async function setup() {
  const schoolId = (await create("schools")).id
  const user = await create("users", { role: "team", team_role: "field" })
  const pending = (changes: Partial<GenerationFields> = {}) =>
    new Generation({
      publicId: null,
      schoolId,
      kind: "briefing",
      status: "pending",
      requestedById: user.id,
      followUpId: null,
      inputFingerprint: FINGERPRINT,
      content: null,
      errorCode: null,
      model: null,
      inputTokens: null,
      outputTokens: null,
      durationMs: null,
      ...changes,
    })
  const start = async (changes: Partial<GenerationFields> = {}) => {
    const result = await generations.createPending({ generation: pending(changes) })
    if (!result.ok) throw new Error(result.code)
    return { created: result.value, publicId: result.value.publicId ?? "" }
  }
  const age = (publicId: string, createdAt: Date) =>
    db().updateTable("crm_generations").set({ created_at: createdAt }).where("public_id", "=", publicId).execute()
  return { schoolId, pending, start, age }
}

test(
  "createPending rend la génération en attente, avec son public_id et son instant ; elle se relit pareil",
  inRollback(async () => {
    const { schoolId, pending, start } = await setup()
    const { created, publicId } = await start()
    expect(publicId).toHaveLength(14)
    expect(created).toEqual(pending({ publicId, createdAt: created.createdAt }))
    expect(Math.abs((created.createdAt?.getTime() ?? 0) - Date.now())).toBeLessThan(5_000)
    expect(await generations.findByPublicId({ publicId })).toEqual(created)
    expect(await generations.pendingFor({ schoolId, kind: "briefing" })).toEqual(created)
    expect(await generations.findByPublicId({ publicId: "inconnue" })).toBeNull()
    expect(await generations.pendingFor({ schoolId, kind: "dictation" })).toBeNull()
  }),
)

test(
  "une seule en attente par école et par type : la seconde est un conflit ; un autre type ou une autre école passe",
  inRollback(async () => {
    const { pending, start } = await setup()
    await start()
    expect(await generations.createPending({ generation: pending() })).toEqual({ ok: false, code: "conflict", errors: {} })
    expect(await rows("crm_generations")).toHaveLength(1)
    await start({ kind: "pedagogy_report" })
    await start({ schoolId: (await create("schools")).id })
  }),
)

test("deux clics simultanés : l'index tranche, un seul gagne", async () => {
  const { pending } = await setup()
  const [winner, loser] = await race(
    () => generations.createPending({ generation: pending() }),
    () => generations.createPending({ generation: pending() }),
  )
  expect([winner.ok, loser]).toEqual([true, { ok: false, code: "conflict", errors: {} }])
})

test(
  "complete garde texte, modèle, jetons et durée ; markFailed le code et la durée ; une nouvelle devient possible",
  inRollback(async () => {
    const { schoolId, start } = await setup()
    const { publicId } = await start()
    const done = await generations.complete({ publicId, content: "Fiche", ...USED })
    expect(done).toMatchObject({ ok: true, value: { status: "done", content: "Fiche", ...USED } })
    expect(await generations.pendingFor({ schoolId, kind: "briefing" })).toBeNull()

    const second = await start()
    const failed = await generations.markFailed({ publicId: second.publicId, errorCode: "provider_error", durationMs: 800 })
    expect(failed).toMatchObject({ ok: true, value: { status: "failed", errorCode: "provider_error", durationMs: 800 } })
    await start()
  }),
)

test(
  "une génération finie n'est jamais réécrite ; une inconnue est not_found",
  inRollback(async () => {
    const { publicId } = await (await setup()).start()
    await generations.complete({ publicId, content: "Fiche", ...USED })
    const failing = { errorCode: "timeout", durationMs: 1 } as const
    expect(await generations.markFailed({ publicId, ...failing })).toMatchObject({ code: "conflict" })
    expect(await generations.complete({ publicId, content: "Autre", ...USED })).toMatchObject({ code: "conflict" })
    expect(await generations.findByPublicId({ publicId })).toMatchObject({ status: "done", content: "Fiche", errorCode: null })

    expect(await generations.markFailed({ publicId: "inconnue", ...failing })).toMatchObject({ code: "not_found" })
    expect(await generations.complete({ publicId: "inconnue", content: "x", ...USED })).toMatchObject({ code: "not_found" })
  }),
)

test(
  "failStale purge l'audio d'une dictée restée en attente",
  inRollback(async () => {
    const { schoolId, start, age } = await setup()
    const { publicId } = await start({ kind: "dictation", inputFingerprint: null })
    const read = async () => (await rows("crm_generations")).find((row) => row.public_id === publicId)
    const slot = { recordType: "Orm::CrmGeneration", recordId: (await read())?.id ?? 0, name: "audio" } as const
    await fileStore.attach({ ...slot, data: new TextEncoder().encode("OCTETS"), filename: "dictation.webm", contentType: "audio/webm" })
    await age(publicId, minutesAgo(10))

    expect(await generations.failStale({ schoolId, kind: "dictation", before: minutesAgo(2) })).toBe(1)

    expect(await fileStore.find(slot)).toBeNull()
    expect(await rows("active_storage_blobs")).toEqual([])
    expect(await read()).toMatchObject({ status: "failed", error_code: "timeout" })
  }),
)

test(
  "failStale laisse une génération récente et les autres écoles ; sans école, elle les ferme toutes",
  inRollback(async () => {
    const { schoolId, start, age } = await setup()
    const mine = await start()
    const theirs = await start({ schoolId: (await create("schools")).id })
    for (const { publicId } of [mine, theirs]) await age(publicId, minutesAgo(10))
    const stale = { schoolId, kind: "briefing" } as const
    expect(await generations.failStale({ ...stale, before: minutesAgo(20) })).toBe(0)
    expect(await generations.failStale({ ...stale, kind: "dictation", before: minutesAgo(2) })).toBe(0)
    expect(await generations.failStale({ ...stale, before: minutesAgo(2) })).toBe(1)
    expect(await generations.findByPublicId({ publicId: mine.publicId })).toMatchObject({ status: "failed", errorCode: "timeout" })
    expect(await generations.findByPublicId({ publicId: theirs.publicId })).toMatchObject({ status: "pending" })
    expect(await generations.failStale({ schoolId: null, kind: null, before: minutesAgo(2) })).toBe(1)
  }),
)

test(
  "latestDone : la dernière terminée de même empreinte, jamais sans empreinte",
  inRollback(async () => {
    const { schoolId, start, age } = await setup()
    const finish = async (content: string, inputFingerprint = FINGERPRINT) => {
      const { publicId } = await start({ inputFingerprint })
      await generations.complete({ publicId, content, ...USED })
      return publicId
    }
    const old = await finish("Ancienne")
    await finish("Récente")
    await finish("Autre", "b".repeat(64))
    await age(old, minutesAgo(2 * 24 * 60))

    const latest = (kind: "briefing" | "dictation", inputFingerprint: string | null) =>
      generations.latestDone({ schoolId, kind, inputFingerprint })
    expect((await latest("briefing", FINGERPRINT))?.content).toBe("Récente")
    expect(await latest("briefing", "c".repeat(64))).toBeNull()
    expect(await latest("dictation", FINGERPRINT)).toBeNull()
    expect(await latest("briefing", null)).toBeNull()
  }),
)

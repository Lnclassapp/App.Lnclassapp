import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { AnswerShuffle } from "@lnclass/domain/assessment/entities/answer-shuffle"
import { SyncOfflineCopy } from "@lnclass/domain/assessment/use-cases/sync-offline-copy"
import { cookieJar, csrfToken, ensureCsrfSecret, newSession, SESSION_COOKIE, writeSession } from "@lnclass/rails-compat"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import type { SyncResults } from "#contracts/assessment/offline-copy-syncs.ts"
import type { OfflinePackModel } from "#contracts/assessment/offline-packs.ts"
import syncs from "#server/api/assessment/offline-copy-syncs.routes.ts"
import packs from "#server/api/assessment/offline-packs.routes.ts"
import { keys } from "#server/config.ts"
import { REQUEST_HEADER } from "#server/http/protection.ts"
import { OfflinePackQuery } from "#server/infrastructure/assessment/queries/offline-pack-query.ts"
import { OfflinePackSigner } from "#server/infrastructure/assessment/repositories/offline-pack-signer.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { DAY, MINUTE, update } from "../../../assessment/queries/support.ts"
import { clientFor, events, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { opened, pupilOf, right } from "./copies-support.ts"
import { blockAccess, reports } from "./offline-support.ts"

withDatabase()
beforeAll(() => testApp([syncs, packs]))
beforeEach(() => setQueue({ enqueue: async () => true }))
afterEach(() => {
  setQueue(null)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const PATH = "/api/offline_copies"
const uuid = (index: number) => `3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f${String(index).padStart(4, "0")}`
const kept = () => db().selectFrom("exercise_sessions").orderBy("id").selectAll().execute()

/** Un élève, un exercice de deux questions, et de quoi fabriquer une copie dont la première réponse seule est juste. */
async function ready() {
  const { exercise, classroom, student, client } = await opened()
  const now = Date.now()
  const at = (minutesAgo: number) => new Date(now - minutesAgo * MINUTE).toISOString()
  const token = async (studentId = student.id, issuedAt = new Date(now - 60 * MINUTE)) => {
    const digest = (await new OfflinePackQuery().call({ publicId: exercise.public_id }))?.digest ?? ""
    return new OfflinePackSigner({ keys: keys(), clock: { now: () => issuedAt } }).sign({
      studentId,
      exerciseId: exercise.id,
      digest,
      issuedAt,
    })
  }
  const [first] = exercise.questions
  if (!first) throw new Error("exercice sans question")
  // Le mélange du paquet a l'identifiant de l'exercice pour graine.
  const ids = first.answers.map(({ id }) => id)
  const shuffled = AnswerShuffle.for({ sessionId: exercise.id, questionId: first.id, ids })
  const answer = { display_order: right(first).map((id) => String(shuffled.indexOf(id))) }
  const valid = await token()
  const copy = (index = 0, overrides: object = {}) => ({
    client_copy_id: uuid(index),
    exercise_public_id: exercise.public_id,
    pack_token: valid,
    started_at: at(10),
    submitted_at: at(1),
    answers: { 1: answer },
    ...overrides,
  })
  const send = (...copies: unknown[]) => client.post<SyncResults>(PATH, { copies })
  const outcomes = async (...copies: unknown[]) =>
    (await send(...copies)).json.results.map((result) => (result.status === "rejected" ? result.reason : result.status))
  return { exercise, classroom, student, client, first, answer, at, token, copy, send, outcomes }
}

it(
  "une page de Rails restée ouverte envoie sa copie sans /api, avec son jeton ; sans lui, rien n'est écrit",
  inRollback(async () => {
    const { client, copy } = await ready()
    const { session, secret } = ensureCsrfSecret(newSession())
    client.cookies.set(SESSION_COOKIE, writeSession(cookieJar(keys()), session))
    const body = { copies: [copy()] }
    expect((await client.post("/offline_copies", body)).status).toBe(422)
    expect(await kept()).toHaveLength(0)
    const reply = await client.post<SyncResults>("/offline_copies", body, { headers: { "X-CSRF-Token": csrfToken(secret) } })
    expect(reply.json.results.map(({ status }) => status)).toEqual(["synced"])
    expect(await kept()).toHaveLength(1)
  }),
)

describe("une copie envoyée", () => {
  it(
    "enregistrée avec la note du serveur, le lien du résultat et le fait d'usage ; la note du téléphone n'est pas lue",
    inRollback(async () => {
      const { student, send, copy } = await ready()
      const reply = await send(copy(0, { score: 100, score_percent: 100, provisional_percent: 100 }))
      const [row] = await kept()
      expect(row).toMatchObject({ client_copy_id: uuid(0), student_id: student.id, score_percent: 50 })
      expect(reply.status).toBe(200)
      expect(reply.json).toEqual({
        results: [{ client_copy_id: uuid(0), status: "synced", percent: 50, url: `/sessions/${row?.public_id}/result` }],
      })
      expect(await events("exercise_completed")).toMatchObject([{ user_id: student.id }])
    }),
  )

  it(
    "une copie enregistrée demande une passe de notifications, une copie déjà reçue n'en demande pas",
    inRollback(async () => {
      const asked: string[] = []
      setQueue({
        enqueue: async (name) => {
          asked.push(name)
          return true
        },
      })
      const { outcomes, copy } = await ready()
      await outcomes(copy())
      expect(asked).toEqual(["communication/deliver_push_notifications"])
      await outcomes(copy())
      expect(asked).toHaveLength(1)
    }),
  )

  it(
    "le jeton du paquet réellement servi est accepté",
    inRollback(async () => {
      const { exercise, client, outcomes, copy } = await ready()
      const { token } = (await client.get<OfflinePackModel>(`/api/exercises/${exercise.public_id}/offline_pack`)).json
      expect(await outcomes(copy(0, { pack_token: token }))).toEqual(["synced"])
    }),
  )

  it(
    "une copie rendue avec l'ancien site porte l'identifiant de la question : même note",
    inRollback(async () => {
      const { first, answer, send, copy } = await ready()
      const { results } = (await send(copy(0, { answers: { [first.id]: answer } }))).json
      expect(results).toMatchObject([{ status: "synced", percent: 50 }])
    }),
  )

  it(
    "deux fois : already_synced, une seule copie",
    inRollback(async () => {
      const { send, copy } = await ready()
      await send(copy())
      expect((await send(copy())).json.results).toMatchObject([{ status: "already_synced", percent: 50 }])
      expect(await kept()).toHaveLength(1)
    }),
  )
})

describe("une copie refusée ne bloque pas les autres", () => {
  it(
    "wrong_owner et invalid, entre une copie qui passe",
    inRollback(async () => {
      const { classroom, token, outcomes, copy } = await ready()
      const other = await pupilOf(classroom.id)
      const foreign = copy(0, { pack_token: await token(other.id) })
      expect(await outcomes(foreign, copy(1), copy(2, { client_copy_id: "pas-un-uuid" }))).toEqual(["wrong_owner", "synced", "invalid"])
      expect(await kept()).toHaveLength(1)
    }),
  )

  it(
    "un caractère nul dans l'exercice, avec un jeton faux : refusé pour son jeton, l'appareil ne retente pas",
    inRollback(async () => {
      const { copy, outcomes } = await ready()
      expect(await outcomes(copy(0, { exercise_public_id: "a\0b", pack_token: "x" }))).toEqual(["wrong_owner"])
    }),
  )

  it(
    "stale : exercice modifié ; expired : jeton de plus de 30 jours ; locked : accès bloqué",
    inRollback(async () => {
      const { first, student, token, outcomes, copy } = await ready()
      expect(await outcomes(copy(0, { pack_token: await token(student.id, new Date(Date.now() - 31 * DAY)) }))).toEqual(["expired"])
      const before = copy(1)
      await update("answers", first.answers[0]?.id ?? 0, { content: "Modifié" })
      expect(await outcomes(before)).toEqual(["stale"])
      const fresh = await token()
      blockAccess()
      expect(await outcomes(copy(2, { pack_token: fresh }))).toEqual(["locked"])
      expect(await kept()).toEqual([])
    }),
  )

  it(
    "paused : la quatrième d'affilée, lue sur les précédentes du même envoi",
    inRollback(async () => {
      const { at, outcomes, copy } = await ready()
      const row = [40, 30, 20, 10].map((ago, index) => copy(index, { started_at: at(ago + 5), submitted_at: at(ago) }))
      expect(await outcomes(...row)).toEqual(["synced", "synced", "synced", "paused"])
    }),
  )

  it(
    "une panne sur la deuxième : les autres sont rangées, elle est rendue « error » et signalée avec son contexte",
    inRollback(async () => {
      const { exercise, outcomes, copy } = await ready()
      const reported = reports()
      const real = SyncOfflineCopy.prototype.call
      let calls = 0
      vi.spyOn(SyncOfflineCopy.prototype, "call").mockImplementation(function (this: SyncOfflineCopy, input) {
        calls += 1
        if (calls === 2) throw new Error("boum")
        return real.call(this, input)
      })
      expect(await outcomes(copy(0), copy(1), copy(2))).toEqual(["synced", "error", "synced"])
      expect((await kept()).map((row) => row.client_copy_id)).toEqual([uuid(0), uuid(2)])
      expect(reported).toMatchObject([
        [{ message: "boum" }, { context: { client_copy_id: uuid(1), exercise_public_id: exercise.public_id } }],
      ])
    }),
  )
})

describe("un envoi refusé en entier : rien n'est écrit", () => {
  it(
    "plus de 20 copies ou un corps d'une autre forme : 422 ; plus de 256 Kio : 413",
    inRollback(async () => {
      const { client, send, copy } = await ready()
      expect((await send(...Array.from({ length: 21 }, (_, index) => copy(index)))).status).toBe(422)
      for (const body of [{ copies: "texte" }, { copies: ["texte"] }, {}]) expect((await client.post(PATH, body)).status).toBe(422)
      expect((await send(copy(0, { answers: { 1: { response_text: "x".repeat(300 * 1024) } } }))).status).toBe(413)
      expect(await kept()).toEqual([])
    }),
  )

  it(
    "élève seulement ; sans notre en-tête, l'envoi forgé est refusé",
    inRollback(async () => {
      const { client, copy } = await ready()
      await expectRights(`POST ${PATH}`, { visitor: 401, teacher: 403, school_admin: 403, team: 403 }, { body: { copies: [copy()] } })
      const forged = { Origin: "https://autre.test", [REQUEST_HEADER]: "" }
      expect((await client.post(PATH, { copies: [copy()] }, { headers: forged })).status).toBe(422)
      expect(await kept()).toEqual([])
    }),
  )

  it(
    "le 31e envoi de la minute : 429 ; un autre élève reste servi",
    inRollback(async () => {
      const { client, send, copy } = await ready()
      const statuses = []
      for (let turn = 0; turn < 30; turn += 1) statuses.push((await client.post(PATH, { copies: [] })).status)
      expect(statuses).toEqual(Array(30).fill(200))
      expect((await send(copy())).status).toBe(429)
      expect(await kept()).toEqual([])
      const other = await clientFor(await create("users", { role: "student" }))
      expect((await other.post(PATH, { copies: [] })).status).toBe(200)
    }),
  )
})

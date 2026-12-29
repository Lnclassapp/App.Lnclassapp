import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import pg from "pg"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { OfflinePackModel } from "#contracts/assessment/offline-packs.ts"
import routes from "#server/api/assessment/offline-packs.routes.ts"
import { keys } from "#server/config.ts"
import { OfflinePackDeliveryRepository } from "#server/infrastructure/assessment/repositories/offline-pack-delivery-repository.ts"
import { OfflinePackSigner } from "#server/infrastructure/assessment/repositories/offline-pack-signer.ts"
import { assignment, done, exerciseWith, update } from "../../../assessment/queries/support.ts"
import { clientFor, events, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { opened, pupilElsewhere } from "./copies-support.ts"
import { blockAccess, reports } from "./offline-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const pathOf = ({ public_id }: { public_id: string }) => `/api/exercises/${public_id}/offline_pack` as const
const deliveries = () => db().selectFrom("offline_pack_deliveries").selectAll().execute()
const sessions = async () => (await db().selectFrom("exercise_sessions").select("id").execute()).length

describe("le paquet de corrigé", () => {
  it(
    "questions avec bonnes réponses, empreinte et jeton signé, en no-store ; il n'ouvre aucune copie",
    inRollback(async () => {
      const { exercise, student, client } = await opened()
      await exerciseWith({ title: "Mitose" }, 2)
      const { status, json, headers } = await client.get<OfflinePackModel>(pathOf(exercise))
      expect(status).toBe(200)
      expect(headers.get("Cache-Control")).toContain("no-store")
      expect(headers.get("Lnclass-Offline")).toBeNull()
      expect(json).toMatchObject({
        exercise_public_id: exercise.public_id,
        title: "Méiose",
        digest: expect.stringMatching(/^[0-9a-f]{16}$/),
      })
      expect(json.questions.map(({ answers }) => answers.map(({ correct }) => correct))).toEqual(Array(2).fill([true, false, false, false]))

      const claims = await new OfflinePackSigner({ keys: keys() }).verify({ token: json.token })
      expect(claims).toMatchObject({ studentId: student.id, exerciseId: exercise.id, digest: json.digest })
      expect(claims?.issuedAt.toISOString().replace(".000Z", "Z")).toBe(json.issued_at)
      expect(Math.abs(Date.now() - Date.parse(json.issued_at))).toBeLessThan(5000)
      expect(await sessions()).toBe(0)
      expect(await events("offline_copy_downloaded")).toMatchObject([{ user_id: student.id }])
    }),
  )

  it(
    "aucun identifiant de la base : numéro de question, rangs locaux",
    inRollback(async () => {
      const { exercise, client } = await opened()
      const { questions } = (await client.get<OfflinePackModel>(pathOf(exercise))).json
      expect(questions.map(({ id }) => id)).toEqual([1, 2])
      expect(questions.flatMap(({ answers }) => answers).some((answer) => "id" in answer)).toBe(false)
      expect([...(questions[0]?.display ?? [])].sort()).toEqual([0, 1, 2, 3])
    }),
  )

  it(
    "assigné en devoir, en attente ou rendu, il est servi et la remise est enregistrée",
    inRollback(async () => {
      const { exercise, classroom, student, client } = await opened()
      const given = await assignment(classroom.id, exercise.id)
      expect((await client.get<OfflinePackModel>(pathOf(exercise))).json.questions).toHaveLength(2)
      const [delivery, ...others] = await deliveries()
      expect(delivery).toMatchObject({ student_id: student.id, exercise_id: exercise.id })
      expect(others).toEqual([])
      await done(student.id, exercise.id, 100, { classroom_assignment_id: given.id })
      expect((await client.get(pathOf(exercise))).status).toBe(200)
    }),
  )

  it(
    "un second appel avance la dernière remise et garde la première",
    inRollback(async () => {
      const { exercise, client } = await opened()
      const first = new Date(Math.floor(Date.now() / 1000) * 1000 + 60_000)
      const last = new Date(first.getTime() + 3_600_000)
      for (const now of [first, last]) {
        vi.useFakeTimers({ toFake: ["Date"], now })
        await client.get(pathOf(exercise))
      }
      expect(await deliveries()).toMatchObject([{ first_delivered_at: first, last_delivered_at: last }])
    }),
  )

  it(
    "remise impossible à écrire : 503, aucun corrigé sans trace, l'erreur est signalée",
    inRollback(async () => {
      const { exercise, client } = await opened()
      const reported = reports()
      const failure = Object.assign(new pg.DatabaseError("boom", 0, "error"), { code: "23514" })
      vi.spyOn(OfflinePackDeliveryRepository.prototype, "record").mockRejectedValue(failure)
      const reply = await client.get(pathOf(exercise))
      expect([reply.status, reply.text.includes("answers"), reported.length]).toEqual([503, false, 1])
    }),
  )
})

describe("les refus : aucun corrigé, aucune remise", () => {
  it(
    "élève seulement",
    inRollback(async () => {
      const { exercise } = await opened()
      await expectRights(`GET ${pathOf(exercise)}`, { visitor: 401, teacher: 403, school_admin: 403, team: 403 })
    }),
  )

  it(
    "un autre niveau, un exercice inconnu ou non publié : 404 ; un accès bloqué : 402",
    inRollback(async () => {
      const { exercise, client } = await opened()
      const elsewhere = await clientFor(await pupilElsewhere())
      const refused = [await elsewhere.get(pathOf(exercise)), await client.get(pathOf({ public_id: "inconnu" }))]
      blockAccess()
      refused.push(await client.get(pathOf(exercise)))
      await update("exercises", exercise.id, { status: "draft" })
      refused.push(await client.get(pathOf(exercise)))
      expect(refused.map(({ status }) => status)).toEqual([404, 404, 402, 404])
      expect(refused.some(({ text }) => text.includes("answers"))).toBe(false)
      expect(await deliveries()).toEqual([])
    }),
  )

  it(
    "au-delà de 30 demandes par minute : 429",
    inRollback(async () => {
      const { client } = await opened()
      const ask = async () => (await client.get(pathOf({ public_id: "inconnu" }))).status
      const statuses = []
      for (let turn = 0; turn < 31; turn += 1) statuses.push(await ask())
      expect(statuses).toEqual([...Array(30).fill(404), 429])
    }),
  )
})

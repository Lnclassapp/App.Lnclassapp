import { inRollback } from "@lnclass/db/testing"
import { beforeAll, describe, expect, it } from "vitest"
import type { OpenedHintModel } from "#contracts/assessment/hints.ts"
import sessionRoutes from "#server/api/assessment/exercise-sessions.routes.ts"
import routes from "#server/api/assessment/hints.routes.ts"
import { session, update } from "../../../assessment/queries/support.ts"
import { type Client, clientFor, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { attempts, opened, pupilOf, readCopy, reload } from "./copies-support.ts"

const HINT = "Pense au rapport de proportionnalité."

withDatabase()
beforeAll(() => testApp([routes, sessionRoutes]))

/** Deux questions, la seconde avec un indice, et la copie ouverte. */
async function hinted() {
  const given = await opened({ title: "Thalès" })
  const [first, second] = given.exercise.questions
  if (!first || !second) throw new Error("deux questions attendues")
  await update("questions", second.id, { hint: HINT })
  return { ...given, first, second, on: await given.start() }
}
const open = (client: Client, { public_id }: { public_id: string }, body: object = { number: 2 }) =>
  client.post<OpenedHintModel>(`/api/exercise_sessions/${public_id}/hints`, body)
const openedIn = async (on: { id: number }) => (await reload(on)).hinted_question_ids

describe("ouvrir un indice", () => {
  it(
    "avant, la copie dit seulement qu'il existe ; ouvert, son texte arrive et reste dans la copie, celui des autres non",
    inRollback(async () => {
      const { client, first, on } = await hinted()
      await update("questions", first.id, { hint: "Un autre indice." })
      const hints = async () => (await readCopy(client, on)).questions.map(({ hasHint, hint }) => [hasHint, hint])
      expect(await hints()).toEqual([
        [true, null],
        [true, null],
      ])
      expect((await open(client, on)).json).toEqual({ number: 2, hint: HINT })
      expect(await hints()).toEqual([
        [true, null],
        [true, HINT],
      ])
    }),
  )

  it(
    "l'ouverture est enregistrée une seule fois, sans tentative ni note",
    inRollback(async () => {
      const { client, second, on } = await hinted()
      for (const _ of [1, 2]) expect((await open(client, on)).status).toBe(200)
      expect(await reload(on)).toMatchObject({ status: "started", score_percent: null, hinted_question_ids: [second.id] })
      expect(await attempts(on)).toEqual([])
    }),
  )

  it(
    "copie rendue, abandonnée, d'un autre élève ou inconnue : le même 404, rien d'enregistré",
    inRollback(async () => {
      const { client, exercise, student, classroom, on } = await hinted()
      const done = await session(student.id, exercise.id, { status: "completed" })
      const abandoned = await session(student.id, exercise.id, { status: "abandoned" })
      const other = await clientFor(await pupilOf(classroom.id))
      const replies = [
        await open(client, done),
        await open(client, abandoned),
        await open(other, on),
        await open(client, { public_id: "inconnu" }),
      ]
      expect(replies.map(({ status, text }) => [status, text])).toEqual(Array(4).fill([404, '{"error":"not_found"}']))
      expect([await openedIn(done), await openedIn(abandoned), await openedIn(on)]).toEqual([[], [], []])
    }),
  )

  it(
    "question sans indice, inexistante, ou numéro absent : 404, rien d'enregistré",
    inRollback(async () => {
      const { client, on, second } = await hinted()
      for (const body of [{ number: 1 }, { number: 3 }, { number: 0 }, { number: "x" }, { number: second.id + 1000 }, {}])
        expect((await open(client, on, body)).status, JSON.stringify(body)).toBe(404)
      expect(await openedIn(on)).toEqual([])
    }),
  )

  it(
    "les droits : l'élève seul",
    inRollback(async () => {
      const { on } = await hinted()
      const path = `POST /api/exercise_sessions/${on.public_id}/hints` as const
      await expectRights(path, { visitor: 401, student: 404, teacher: 403, school_admin: 403, team: 403 }, { body: { number: 2 } })
      expect(await openedIn(on)).toEqual([])
    }),
  )
})

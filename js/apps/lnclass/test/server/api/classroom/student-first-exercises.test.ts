import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { FirstExerciseModel } from "#contracts/classroom/student-first-exercises.ts"
import studentFirstExercises from "#server/api/classroom/student-first-exercises.routes.ts"
import shell from "#server/api/shared/shell.routes.ts"
import type { ShellModel } from "#web/lib/shell.ts"
import { session } from "../../../assessment/queries/support.ts"
import { type Client, clientFor, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { ayaInClass } from "./student-support.ts"

withDatabase()
testApp([studentFirstExercises, shell])

const PATH = "/api/students/first-exercise"
const NONE = { exercise: null }
const read = async (client: Client) => (await client.get<FirstExerciseModel>(PATH)).json
/** Le drapeau de la session : les écrans suivants portent-ils encore la fenêtre ? */
const isPrompted = async (client: Client) => (await client.get<ShellModel>("/api/shell")).json.firstExercisePrompt

describe("GET /students/first-exercise", () => {
  it(
    "CA-15 : l'élève seul",
    inRollback(() => expectRights(`GET ${PATH}`, { visitor: 401, student: 200, teacher: 403, school_admin: 403, team: 403 })),
  )

  it(
    "CA-13 : l'exercice à commencer, sa matière et sa leçon ; repris à la question suivante une fois commencé",
    inRollback(async () => {
      const { client, aya, exercise } = await ayaInClass()
      const first = await exercise("Les étapes de la méiose", { questions: 3 })
      const start = {
        kind: "start",
        exercisePublicId: first.public_id,
        title: "Les étapes de la méiose",
        lessonName: "Génétique",
        materialName: "SVT",
        sessionPublicId: null,
        resumeNumber: null,
        assigned: false,
      }
      expect(await read(client)).toEqual({ exercise: start })

      const copy = await session(aya.id, first.id, { answered_count: 1 })
      expect((await read(client)).exercise).toMatchObject({ kind: "resume", sessionPublicId: copy.public_id, resumeNumber: 2 })
      expect(await isPrompted(client)).toBe(true)
    }),
  )

  it(
    "le devoir de la classe d'un élève venu par le code passe devant",
    inRollback(async () => {
      const { pupil, assigned, exercise } = await ayaInClass()
      await exercise("Du niveau")
      await assigned("Méiose, les étapes")
      const brought = await clientFor(await pupil({}, "code"))
      expect((await read(brought)).exercise).toMatchObject({ title: "Méiose, les étapes", materialName: "SVT", assigned: true })
    }),
  )

  it(
    "rien à proposer, ou une copie abandonnée : la fenêtre pourra revenir",
    inRollback(async () => {
      const { client, aya, exercise } = await ayaInClass()
      expect([await read(client), await isPrompted(client)]).toEqual([NONE, true])
      await session(aya.id, (await exercise("Abandonné")).id, { status: "abandoned" })
      await read(client)
      expect(await isPrompted(client)).toBe(true)
    }),
  )

  it(
    "CA-14 : une copie rendue, quelle que soit la note : rien, et la fenêtre ne revient plus",
    inRollback(async () => {
      const { client, exercise, completed } = await ayaInClass()
      await completed(await exercise("Rendu"), 10)
      await exercise("Mitose")
      expect([await isPrompted(client), await read(client), await isPrompted(client)]).toEqual([true, NONE, false])
    }),
  )

  it(
    "sans classe : rien, sans drapeau",
    inRollback(async () => {
      const client = await clientFor(await create("users", { role: "student" }))
      expect([await read(client), await isPrompted(client)]).toEqual([NONE, true])
    }),
  )
})

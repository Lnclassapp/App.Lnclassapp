import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { AssignedSheetModel, FillAssignedSheetModel } from "#contracts/classroom/student-assigned-sheets.ts"
import { t } from "#i18n/server.ts"
import routes from "#server/api/classroom/student-assigned-sheets.routes.ts"
import { assignment, done } from "../../../assessment/queries/support.ts"
import { createClassroom, createCourse, createEssential, createMaterial, exerciseOf } from "../../../catalog/queries/support.ts"
import { clientFor, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { pupilOf } from "../assessment/copies-support.ts"

withDatabase()
await testApp(routes)

const BATCH = "BATCHDEVOIRXXX"
const DAY = 86_400_000
const pathOf = (sheet: string): `/${string}` => `/api/students/classroom/devoirs/${sheet}`
const SHEET = pathOf(`devoir-${BATCH.toLowerCase()}`)

/** Trois exercices d'une notion, assignés ensemble à la 3e 1 : un « Prépare devoirs ». */
async function setup() {
  const course = await createCourse({ name: "Thalès", material: await createMaterial("Mathématiques") })
  const notion = await createEssential(course, { name: "La propriété de Thalès", position: 1 })
  const classroom = await createClassroom({ level_id: course.level_id, name: "3e 1" })
  const due_on = new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10)
  const exercises = []
  const assignments = []
  for (const rank of [1, 2, 3]) {
    const exercise = await exerciseOf(notion, { title: `Devoir ${rank}`, questions: 1 })
    exercises.push(exercise)
    assignments.push(
      await assignment(classroom.id, exercise.id, { batch_public_id: BATCH, assigned_at: new Date(Date.now() - 3_600_000), due_on }),
    )
  }
  const student = await pupilOf(classroom.id)
  return { course, notion, classroom, due_on, exercises, assignments, student, client: await clientFor(student) }
}
type Context = Awaited<ReturnType<typeof setup>>
const withSheet = (check: (context: Context) => Promise<void>) => inRollback(async () => check(await setup()))
const idsOf = (rows: readonly { publicId: string }[]) => rows.map(({ publicId }) => publicId).sort()

it(
  "l'élève lit le devoir reçu : cartouche et exercices, sans indice, ni réponse, ni assignation",
  withSheet(async ({ client, exercises, due_on }) => {
    const reply = await client.get<AssignedSheetModel>(SHEET)
    const { exercises: shown, ...heading } = reply.json
    expect([reply.status, heading]).toEqual([
      200,
      {
        domId: `devoir-${BATCH.toLowerCase()}`,
        kind: "devoirs",
        number: 1,
        position: 1,
        total: 1,
        assignedOn: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
        dueOn: due_on,
        notion: "La propriété de Thalès",
        remember: null,
        notions: ["La propriété de Thalès"],
        courses: ["Thalès"],
        materials: ["Mathématiques"],
      },
    ])
    expect(idsOf(shown)).toEqual(exercises.map(({ public_id }) => public_id).sort())
    expect(reply.text).not.toMatch(/"(id|hint|response|verdict|correct|title|status|handIns)"/)
  }),
)

it(
  "la feuille à remplir : l'assignation à rendre de chaque exercice, et la copie rendue",
  withSheet(async ({ client, student, exercises, assignments }) => {
    const [exercise, given] = [exercises[0], assignments[0]]
    if (!exercise || !given) throw new Error("devoir absent")
    const copy = await done(student.id, exercise.id, 100, { classroom_assignment_id: given.id })
    const { status, json } = await client.get<FillAssignedSheetModel>(`${SHEET}/remplir`)
    expect([status, json.redo, idsOf(json.exercises)]).toEqual([200, null, exercises.map(({ public_id }) => public_id).sort()])
    expect(json.handIns).toEqual(Object.fromEntries(exercises.map((row, index) => [row.public_id, assignments[index]?.public_id])))
    expect(json.exercises.filter((row) => row.copy).map((row) => [row.publicId, row.copy?.sessionPublicId])).toEqual([
      [exercise.public_id, copy.public_id],
    ])
  }),
)

it(
  "« Refaire l'exercice » : seulement un exercice du devoir, toute autre valeur est ignorée",
  withSheet(async ({ client, notion, exercises }) => {
    const asked = exercises[1]?.public_id
    const redo = async (query: string) => (await client.get<FillAssignedSheetModel>(`${SHEET}/remplir${query}`)).json.redo
    expect(await redo(`?redo=${asked}`)).toBe(asked)
    for (const query of [`?redo=${(await exerciseOf(notion)).public_id}`, "?redo=inconnu", "?redo=", `?redo[]=${asked}`])
      expect(await redo(query), query).toBeNull()
  }),
)

it(
  "devoir d'une autre classe ou inconnu : « Ma classe » et son message, sur les deux pages",
  withSheet(async ({ client, course, notion }) => {
    const other = await createClassroom({ level_id: course.level_id, name: "3e 2" })
    await assignment(other.id, (await exerciseOf(notion, { title: "Secret" })).id, { batch_public_id: "OTHERBATCHXXXX" })
    const gone = { redirect: "/students/classroom", flash: { kind: "alert", message: t("catalog.courses.sheets.gone") } }
    const hidden = pathOf("devoir-otherbatchxxxx")
    for (const path of [hidden, `${hidden}/remplir`, pathOf("sujet-9"), `${pathOf("devoir-inconnu")}/remplir`])
      expect((await client.get(path)).json, path).toEqual(gone)
    // L'élève d'une autre classe ne voit pas celui-ci.
    const stranger = await clientFor(await pupilOf(other.id))
    expect((await stranger.get(SHEET)).json).toEqual(gone)
  }),
)

it(
  "élève seulement : enseignant, direction et équipe 403, sans compte 401",
  withSheet(async () => {
    const rights = { visitor: 401, teacher: 403, school_admin: 403, team: 403 }
    await expectRights(`GET ${SHEET}`, rights)
    await expectRights(`GET ${SHEET}/remplir`, rights)
  }),
)

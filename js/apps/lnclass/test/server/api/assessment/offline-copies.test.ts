import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { offlineKeyFor } from "@lnclass/rails-compat"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { OfflineSheetModel } from "#contracts/assessment/offline-copies.ts"
import routes from "#server/api/assessment/offline-copies.routes.ts"
import { keys } from "#server/config.ts"
import { exerciseWith, kindQuestion, pairs, update } from "../../../assessment/queries/support.ts"
import { clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { classroomOf, pupilElsewhere, pupilOf } from "./copies-support.ts"
import { blockAccess } from "./offline-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
afterEach(() => void vi.restoreAllMocks())

/** Un exercice d'une question de chaque type, et un élève de son niveau. */
async function prepared() {
  const exercise = await exerciseWith({ title: "Méiose", statement: "Un sujet." }, 1)
  await update("questions", exercise.questions[0]?.id ?? 0, { explanation: "Explication secrète.", hint: "Un indice secret" })
  const add = (type: string, answers: Parameters<typeof kindQuestion>[2], attributes: object) =>
    kindQuestion(exercise.id, type, answers, attributes)
  await add("numeric", ["4.8"], { content: "Mesure ?", numeric_tolerance: "0.5", explanation: "Valeur 4.8" })
  await add("ordering", ["Premier", "Deuxième", "Troisième"], { content: "Ordonne" })
  await add("matching", pairs(["Gauche1", "Droite1"], ["Gauche2", "Droite2"], ["Gauche3", "Droite3"]), { content: "Relie" })
  await add("select", ["rouge", { content: "bleu", correct: false }], { content: "Le ciel est ___." })
  await add("fill_blank", ["Abidjan"], { content: "Capitale : ___" })
  await add("written", [], { content: "Explique", explanation: "Corrigé type rédigé" })
  const student = await pupilOf((await classroomOf(exercise.course_id)).id)
  const path = `/api/exercises/${exercise.public_id}/offline_copy`
  return { exercise, student, path, client: await clientFor(student) }
}

describe("la feuille de la copie hors ligne", () => {
  it(
    "sujet et questions de chaque type, numérotées, sans session ouverte ; gardable sous la clé de l'élève",
    inRollback(async () => {
      const { exercise, student, path, client } = await prepared()
      const { status, json, headers } = await client.get<OfflineSheetModel>(path)
      expect(status).toBe(200)
      expect(json).toMatchObject({ exercisePublicId: exercise.public_id, exerciseTitle: "Méiose", statement: "Un sujet.", figure: null })
      expect(json.questions.map(({ number, kind, counted }) => [number, kind, counted])).toEqual([
        [1, "choice", true],
        [2, "numeric", true],
        [3, "ordering", true],
        [4, "matching", true],
        [5, "select", true],
        [6, "fill_blank", true],
        [7, "written", false],
      ])
      const [choice, , ordering, matching] = json.questions
      expect([choice?.answers.length, ordering?.items.length, matching?.items.length, matching?.prompts]).toEqual([
        4,
        3,
        3,
        ["Gauche1", "Gauche2", "Gauche3"],
      ])
      expect([headers.get("Lnclass-Offline"), headers.get("Lnclass-Offline-Key")]).toEqual(["keep", offlineKeyFor(keys(), student.id)])
      expect(await db().selectFrom("exercise_sessions").selectAll().execute()).toEqual([])
    }),
  )

  it(
    "aucune bonne réponse, aucune explication, aucun indice, aucun identifiant",
    inRollback(async () => {
      const { path, client } = await prepared()
      const { text } = await client.get(path)
      for (const secret of ["Explication secrète", "Corrigé type rédigé", "4.8", "Un indice secret", "Abidjan"])
        expect(text).not.toContain(secret)
      expect(text).not.toMatch(/"(correct|id|hint|hasHint|explanation)":/)
    }),
  )
})

describe("les refus, jamais gardés", () => {
  it(
    "élève seulement ; un visiteur va à la connexion",
    inRollback(async () => {
      const { path } = await prepared()
      await expectRights(`GET ${path as `/${string}`}`, { visitor: 401, teacher: 403, school_admin: 403, team: 403 })
      const teacher = await signInAs("teacher")
      expect((await teacher.get(path)).headers.get("Lnclass-Offline")).toBeNull()
    }),
  )

  it(
    "un autre niveau, un exercice inconnu ou non publié : 404",
    inRollback(async () => {
      const { exercise, path, client } = await prepared()
      expect((await (await clientFor(await pupilElsewhere())).get(path)).status).toBe(404)
      expect((await client.get("/api/exercises/inconnu/offline_copy")).status).toBe(404)
      await update("exercises", exercise.id, { status: "draft" })
      const refused = await client.get(path)
      expect([refused.status, refused.headers.get("Lnclass-Offline")]).toEqual([404, null])
    }),
  )

  it(
    "un accès bloqué mène à Mon abonnement",
    inRollback(async () => {
      const { path, client } = await prepared()
      blockAccess()
      expect(await client.get(path)).toMatchObject({ status: 200, json: { redirect: "/abonnement" } })
    }),
  )
})

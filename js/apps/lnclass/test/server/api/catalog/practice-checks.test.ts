import { db, sql } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { Access } from "@lnclass/domain/billing/entities/access"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { PracticeReply } from "#contracts/catalog/practice-checks.ts"
import practiceChecks from "#server/api/catalog/practice-checks.routes.ts"
import { practiceResponses } from "#server/api/catalog/practice-responses.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { takeBillingReturn } from "#server/http/visit-session.ts"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"
import { type CourseRow, createCourse, createEssential, createLevel, type EssentialRow } from "../../../catalog/queries/support.ts"
import { type Client, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { digestOf, displayIndex, EXPLANATION, practiceNotion, practiceOf, questions, select, signInStudentFor } from "./revision-support.ts"

withDatabase()
const billingReturn = (router: Router): void => {
  router.post("/api/test/billing-return", signedIn(), (c) => c.json({ path: takeBillingReturn(c) }))
}
testApp([practiceChecks, billingReturn])
afterEach(() => vi.restoreAllMocks())

const { numeric, choice, notebook, written } = questions
const DIGEST = digestOf(numeric, choice)
const RIGHT = { "0": { blanks: { "0": "4,8" } } }

const post = (client: Client, course: { slug: string }, notion: { slug: string }, answers: unknown = {}, digest: unknown = DIGEST) =>
  client.post<PracticeReply>(`/api/courses/${course.slug}/notions/${notion.slug}/practice_check`, { digest, answers })
const verdicts = (reply: PracticeReply) => reply.check?.questions.map((question) => question.verdicts)
async function lesson(): Promise<{ course: CourseRow; notion: EssentialRow }> {
  const course = await createCourse({ name: "Racines carrées" })
  return { course, notion: await practiceNotion(course, [numeric, choice]) }
}

describe("droits", () => {
  it(
    "visiteur : renvoyé à la connexion",
    inRollback(async () => {
      const { course, notion } = await lesson()
      expect((await post(visitor(), course, notion)).status).toBe(401)
    }),
  )

  it(
    "404 sans rien confirmer : notion ou leçon en brouillon, autre niveau, notion inconnue ou sans entraînement ; l'équipe relit",
    inRollback(async () => {
      const { course } = await lesson()
      const draft = await practiceNotion(course, [numeric], { name: "Brouillon", status: "draft" })
      const draftCourse = await createCourse({ status: "draft", level: { id: course.level_id }, material: { id: course.material_id } })
      const inDraft = await practiceNotion(draftCourse, [numeric])
      const elsewhere = await createCourse({ level: await createLevel(), material: { id: course.material_id } })
      const other = await practiceNotion(elsewhere, [numeric])
      const bare = await createEssential(course, { sheet: { remember: "a", method: ["b"], example: {}, pitfall: "c" } })
      const student = await signInStudentFor(course)
      const cases = [
        [course, draft],
        [draftCourse, inDraft],
        [elsewhere, other],
        [course, { slug: "inconnue" }],
        [course, bare],
      ] as const
      for (const [lessonOf, notion] of cases) {
        const reply = await post(student, lessonOf, notion, RIGHT)
        expect([reply.status, reply.json], notion.slug).toEqual([404, { error: "not_found" }])
      }

      const teacher = await signInAs("teacher")
      expect((await post(teacher, course, draft)).status).toBe(404)
      expect((await post(teacher, draftCourse, inDraft)).status).toBe(404)
      expect((await post(await signInAs("team"), draftCourse, inDraft, {}, digestOf(numeric))).status).toBe(200)
    }),
  )

  it(
    "période gratuite finie : 402 dans le cadre, même au-delà de la limite ; la leçon est gardée pour le retour",
    inRollback(async () => {
      const { course, notion } = await lesson()
      const student = await signInStudentFor(course)
      vi.spyOn(StudentAccessQuery.prototype, "call").mockResolvedValue(
        new Access({ status: "blocked", daysLeft: 0, subscribedUntil: null }),
      )
      for (let index = 1; index <= 31; index++) {
        const { status, json } = await post(student, course, notion, RIGHT)
        expect(status).toBe(402)
        expect(json).toEqual({
          state: "subscription_required",
          errors: { base: ["Ta période gratuite est terminée. Abonne-toi pour continuer."] },
        })
      }
      expect((await student.post("/api/test/billing-return")).json).toEqual({ path: `/courses/${course.slug}` })
    }),
  )
})

describe("« Vérifier »", () => {
  let course: CourseRow
  let notion: EssentialRow
  const within = (body: () => Promise<void>) =>
    inRollback(async () => {
      ;({ course, notion } = await lesson())
      await body()
    })

  it(
    "tout est juste : un verdict par case, puis le corrigé",
    within(async () => {
      const right = displayIndex(practiceOf(numeric, choice), 1, 0)
      const { status, json } = await post(await signInStudentFor(course), course, notion, { ...RIGHT, "1": { ids: [right] } })
      expect(status).toBe(200)
      expect(json).toEqual({
        state: "checked",
        check: {
          status: "all_correct",
          questions: [
            { number: 1, verdicts: ["correct"], expected: ["4,8 cm"], explanation: EXPLANATION },
            { number: 2, verdicts: ["correct"], expected: ["7"], explanation: EXPLANATION },
          ],
        },
      })
    }),
  )

  it(
    "une case fausse, une case vide",
    within(async () => {
      const { json } = await post(await signInStudentFor(course), course, notion, { "0": { blanks: { "0": "5" } } })
      expect(json.check?.status).toBe("some_wrong")
      expect(verdicts(json)).toEqual([["wrong"], ["blank"]])
    }),
  )

  it(
    "rien n'est écrit : aucune table ne gagne de ligne, hors le compteur d'essais",
    within(async () => {
      const student = await signInStudentFor(course)
      const tables = await sql<{
        name: string
      }>`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'solid_cache_entries'`.execute(db())
      const counts = async () => {
        const found: Record<string, unknown> = {}
        for (const { name } of tables.rows)
          found[name] = (await sql<{ count: number }>`SELECT count(*) AS count FROM ${sql.table(name)}`.execute(db())).rows[0]?.count
        return found
      }
      const before = await counts()
      expect((await post(student, course, notion, RIGHT)).status).toBe(200)
      expect(await counts()).toEqual(before)
    }),
  )

  it(
    "entraînement changé depuis l'affichage : 409, rien n'est jugé",
    within(async () => {
      const student = await signInStudentFor(course)
      for (const digest of ["0000000000000000", null, { a: 1 }]) {
        const { status, json } = await post(student, course, notion, RIGHT, digest)
        expect(status).toBe(409)
        expect(json).toEqual({ state: "changed", errors: { base: ["Cet exercice a changé : recharge la fiche."] } })
      }
    }),
  )

  it(
    "réponses forgées : jugées vides, jamais une erreur",
    within(async () => {
      const student = await signInStudentFor(course)
      const forged = { "0": "x", "1": { ids: "oops", blanks: [1] }, "99": { blanks: { "0": "4,8" } } }
      for (const answers of [forged, "x", ["x"], null]) {
        const { status, json } = await post(student, course, notion, answers)
        expect(status).toBe(200)
        expect(verdicts(json)).toEqual([["blank"], ["blank"]])
      }
    }),
  )

  it(
    "liste : un choix vide, illisible ou hors des bornes est une case à compléter",
    within(async () => {
      const given = [select(), select(2)]
      const list = await practiceNotion(course, given, { name: "Liste" })
      const student = await signInStudentFor(course)
      for (const value of ["", "abc", "99", "-1"]) {
        const answers = { "0": { blanks: { "0": value } }, "1": { blanks: { "0": value, "1": value } } }
        const { status, json } = await post(student, course, list, answers, digestOf(...given))
        expect(status, value).toBe(200)
        expect(verdicts(json), value).toEqual([["blank"], ["blank", "blank"]])
      }
    }),
  )

  it(
    "cahier ou réponse rédigée : le corrigé sans verdict",
    within(async () => {
      const student = await signInStudentFor(course)
      for (const question of [notebook, written]) {
        const open = await practiceNotion(course, [question])
        const { json } = await post(student, course, open, { "0": { text: "Parce que." } }, digestOf(question))
        expect(json.check).toEqual({
          status: "done",
          questions: [{ number: 1, verdicts: [], expected: [], explanation: EXPLANATION }],
        })
      }
    }),
  )
})

describe("limite de 30 vérifications par minute et par compte", () => {
  it(
    "au-delà : 429 sans verdict ; un entraînement changé répond 409, un autre niveau 404 ; un autre élève reste servi",
    inRollback(async () => {
      const { course, notion } = await lesson()
      const elsewhere = await createCourse({ level: await createLevel() })
      const other = await practiceNotion(elsewhere, [numeric])
      const served = await signInStudentFor(course)
      for (let index = 1; index <= 30; index++) expect((await post(served, course, notion)).status).toBe(200)

      const limited = await post(served, course, notion, RIGHT)
      expect(limited.status).toBe(429)
      expect(limited.json).toEqual({
        state: "rate_limited",
        errors: { base: ["Trop de vérifications d'un coup : attends une minute."] },
      })
      expect((await post(served, course, notion, RIGHT, "0000000000000000")).status).toBe(409)
      expect((await post(served, elsewhere, other, RIGHT)).status).toBe(404)
      expect((await post(await signInStudentFor(course), course, notion, RIGHT)).status).toBe(200)
    }),
  )
})

it("practiceResponses : au plus 6 questions de 6 cases et 10 propositions, tout en texte", () => {
  const many = (count: number, value: unknown) => Object.fromEntries(Array.from({ length: count }, (_, index) => [index, value]))
  const responses = practiceResponses(many(8, { blanks: many(8, 3), ids: Array(12).fill(1), order: "x", text: null }))
  expect(Object.keys(responses)).toHaveLength(6)
  expect(responses["0"]).toEqual({ blanks: many(6, "3"), ids: Array(10).fill("1"), order: [], text: "" })
  expect(practiceResponses({ "0": 4 })).toEqual({ "0": {} })
})

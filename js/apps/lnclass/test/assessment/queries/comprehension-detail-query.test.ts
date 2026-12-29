import { randomUUID } from "node:crypto"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { type ComprehensionDetail, ComprehensionDetailQuery } from "#server/infrastructure/assessment/queries/comprehension-detail-query.ts"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"
import {
  assignment,
  attempt,
  badge as badgeRow,
  DAY,
  database,
  deliverPack,
  done,
  exerciseWith,
  gap,
  join,
  leave,
  MINUTE,
  queriesOf,
  recordMedal,
  session,
  student,
  update,
} from "./support.ts"

database()
const HOUR = 60 * MINUTE
/** { position de la question → juste } : les tentatives d'une session. */
type Answers = Record<number, boolean>
const NONE = { none: 0, bronze: 0, silver: 0, gold: 0, diamond: 0 }

async function setup() {
  const classroom = await create("classrooms")
  const exercise = await exerciseWith({}, 3)
  const given = await assignment(classroom.id, exercise.id)
  const essentialId = exercise.essential_id ?? 0
  const clock = { now: Date.UTC(2026, 9, 5, 8) }
  let names = 0

  const detail = async (badge: string | null = null, input: { assignmentPublicId?: string; classroomPublicId?: string } = {}) => {
    const row = await new ComprehensionDetailQuery().call({
      classroomPublicId: classroom.public_id,
      assignmentPublicId: given.public_id,
      badge,
      ...input,
    })
    if (row === null) throw new Error("aucun détail")
    return row
  }
  /** Les sessions finissent à une heure d'écart. */
  const handIn = async (studentId: number, score: number, answers: Answers = {}, attributes: Parameters<typeof done>[3] = {}) => {
    clock.now += HOUR
    const copy = await done(studentId, exercise.id, score, {
      classroom_assignment_id: given.id,
      completed_at: new Date(clock.now),
      ...attributes,
    })
    await recordMedal(copy)
    for (const [position, correct] of Object.entries(answers))
      await attempt(copy, { questionId: exercise.questions[Number(position) - 1]?.id ?? 0, correct })
    return copy
  }
  const pupil = async (scores: number[], answers: Answers[] = [], name = `Élève N${++names}`) => {
    const [first_name = "", last_name = ""] = name.split(" ")
    const user = await student(classroom.id, { first_name, last_name })
    for (const [index, score] of scores.entries()) await handIn(user.id, score, answers[index])
    return user
  }
  return { classroom, exercise, given, essentialId, clock, detail, handIn, pupil }
}

const counts = (detail: ComprehensionDetail) => detail.questions.map((question) => [question.correct, question.answered])
const rates = (detail: ComprehensionDetail) => detail.questions.map((question) => question.rate)
const names = (detail: ComprehensionDetail) => detail.students.map((row) => row.displayName)

describe("ComprehensionDetailQuery", () => {
  it(
    "les médailles et la synthèse des signes, sans les élèves d'une seule session",
    inRollback(async () => {
      const { detail, pupil } = await setup()
      for (const scores of [[30, 90], [72, 72], [60, 65], [90, 40], [40], [30], []])
        await pupil(
          scores,
          scores.map(() => ({ 1: true, 2: false })),
        )

      const result = await detail()
      expect(result).toMatchObject({ done: 6, present: 7, category: "acquired", readable: true, selected: null })
      expect(result.badgeCounts).toEqual({ ...NONE, bronze: 3, silver: 1, gold: 2 })
      expect(result.trendCounts).toEqual({ progress: 1, flat: 2, decline: 1 })
      expect(result.students).toHaveLength(6)
    }),
  )

  it(
    "faits et présents sont ceux du suivi : une remédiation compte ; ni autre classe, ni commencée, ni parti, ni anonymisé",
    inRollback(async () => {
      const { classroom, exercise, given, essentialId, detail, handIn, pupil } = await setup()
      const present = await pupil([80])
      await handIn(present.id, 100, {}, { knowledge_gap_id: (await gap(present.id, essentialId)).id })
      const elsewhere = await assignment((await create("classrooms")).id, exercise.id)
      await handIn(present.id, 100, {}, { classroom_assignment_id: elsewhere.id })
      await session(present.id, exercise.id, { classroom_assignment_id: given.id })
      await leave((await pupil([20])).id)
      await update("users", (await pupil([20])).id, { anonymized_at: new Date() })

      const followUp = (await AssignmentFollowUpQuery.counts({ classroomId: classroom.id, assignmentIds: [given.id] })).get(given.id)
      const result = await detail()
      expect(followUp).toMatchObject({ done: 1, pending: 0 })
      expect([result.done, result.present]).toEqual([1, 1])
      expect(result.students).toMatchObject([{ best: 100, grade: 20, badge: "diamond" }])
    }),
  )

  it(
    "25 % puis 75 % en remédiation : Argent, un progrès, les questions lues sur la remédiation",
    inRollback(async () => {
      const { essentialId, detail, handIn, pupil } = await setup()
      const awa = await pupil([25], [{ 1: false, 2: false, 3: true }], "Awa Remédiée")
      await handIn(awa.id, 75, { 1: true, 2: true, 3: false }, { knowledge_gap_id: (await gap(awa.id, essentialId)).id })

      const result = await detail()
      expect(result.badgeCounts).toEqual({ ...NONE, silver: 1 })
      expect(result.trendCounts).toEqual({ progress: 1, flat: 0, decline: 0 })
      expect(result.students).toMatchObject([
        { publicId: awa.public_id, displayName: "Awa Remédiée", best: 75, grade: 15, badge: "silver" },
      ])
      expect(rates(result)).toEqual([100, 100, 0])
      expect(counts(result)).toEqual([
        [1, 1],
        [1, 1],
        [0, 1],
      ])
    }),
  )

  it(
    "personne ne l'a fait : tout à zéro",
    inRollback(async () => {
      const { detail, pupil } = await setup()
      await pupil([])

      const result = await detail()
      expect(result).toMatchObject({ done: 0, present: 1, category: null, readable: false, selected: null, weakestQuestion: null })
      expect(result).toMatchObject({ badgeCounts: NONE, trendCounts: { progress: 0, flat: 0, decline: 0 }, students: [] })
      expect(rates(result)).toEqual([null, null, null])
      expect(counts(result)).toEqual([
        [0, 0],
        [0, 0],
        [0, 0],
      ])
    }),
  )

  it(
    "sous 5 élèves, pas de lecture, mais chacun est listé",
    inRollback(async () => {
      const { detail, pupil } = await setup()
      for (let index = 0; index < 4; index++) await pupil([60])
      const four = await detail()
      expect(four).toMatchObject({ done: 4, category: null, readable: false })
      expect(four.students).toHaveLength(4)

      await pupil([60])
      expect(await detail()).toMatchObject({ category: "fragile", readable: true })
    }),
  )

  it(
    "la case demandée filtre les élèves, sans changer les nombres ; une case inconnue est ignorée",
    inRollback(async () => {
      const { detail, pupil } = await setup()
      await pupil([90])
      await pupil([90])
      await pupil([55], [], "Awa Bronze")
      await pupil([100], [], "Yao Diamant")
      await pupil([72], [], "Zoé Argent")
      await pupil([30], [], "Ali Pas-Encore")

      expect((await detail("bronze")).selected).toBe("bronze")
      expect(names(await detail("diamond"))).toEqual(["Yao Diamant"])
      expect(names(await detail("silver"))).toEqual(["Zoé Argent"])
      expect(names(await detail("bronze"))).toEqual(["Awa Bronze", "Ali Pas-Encore"])
      expect(names(await detail("none"))).toEqual([])
      expect((await detail("gold")).students).toHaveLength(2)
      const unknown = await detail("unknown")
      expect([unknown.selected, unknown.students.length]).toEqual([null, 6])
      expect((await detail("bronze")).badgeCounts).toEqual((await detail()).badgeCounts)
    }),
  )

  it(
    "20 % avec un Bronze enregistré est dans la case Bronze ; un score sans médaille reste « Pas encore »",
    inRollback(async () => {
      const { classroom, exercise, given, detail } = await setup()
      const copy = async (first_name: string, last_name: string, score: number) =>
        done((await student(classroom.id, { first_name, last_name })).id, exercise.id, score, { classroom_assignment_id: given.id })
      await badgeRow(await copy("Awa", "Vingt", 20), "bronze")
      await copy("Ali", "Sans", 90)

      const result = await detail()
      expect(result.badgeCounts).toEqual({ ...NONE, none: 1, bronze: 1 })
      expect(result.students).toMatchObject([
        { displayName: "Ali Sans", badge: "none" },
        { displayName: "Awa Vingt", badge: "bronze" },
      ])
      expect(names(await detail("bronze"))).toEqual(["Awa Vingt"])
    }),
  )

  it(
    "le palier d'un score est celui de Grading (ADR-0106)",
    inRollback(async () => {
      const { detail, pupil } = await setup()
      for (const score of [47, 49, 50, 70, 80, 98, 100]) await pupil([score])

      expect((await detail()).badgeCounts).toEqual({ none: 0, bronze: 3, silver: 1, gold: 2, diamond: 1 })
    }),
  )

  it(
    "le taux d'une question sur les meilleures sessions, null sans tentative, numérotées dans l'ordre de l'exercice",
    inRollback(async () => {
      const { exercise, detail, pupil } = await setup()
      await update("questions", exercise.questions[0]?.id ?? 0, { position: 30 })
      await pupil(
        [40, 90],
        [
          { 2: true, 1: true },
          { 2: true, 1: true },
        ],
      )
      await pupil([100, 80], [{ 2: false }, { 2: true }])
      await pupil([70], [{ 2: false }])

      expect((await detail()).questions).toEqual([
        { number: 1, content: "<p>Question 2</p>", rate: 33, correct: 1, answered: 3 },
        { number: 2, content: "<p>Question 3</p>", rate: null, correct: 0, answered: 0 },
        { number: 3, content: "<p>Question 1</p>", rate: 100, correct: 1, answered: 1 },
      ])
    }),
  )

  it(
    "par question et par case : justes sur leur meilleure session, sur ceux qui y ont répondu",
    inRollback(async () => {
      const { detail, pupil } = await setup()
      await pupil(
        [40, 60],
        [
          { 1: true, 2: false, 3: false },
          { 1: true, 2: true, 3: false },
        ],
      )
      await pupil(
        [30, 65],
        [
          { 1: false, 2: false, 3: false },
          { 1: false, 2: true, 3: false },
        ],
      )
      await pupil([90], [{ 1: true }])

      const read = async (badge: string | null) => counts(await detail(badge))
      // biome-ignore format: une ligne par case
      expect([await read("bronze"), await read("gold"), await read(null)]).toEqual([
        [[1, 2], [2, 2], [0, 2]],
        [[1, 1], [0, 0], [0, 0]],
        [[2, 3], [2, 2], [0, 2]],
      ])
      const bronze = await detail("bronze")
      expect(bronze.classQuestions).toEqual((await detail()).questions)
    }),
  )

  it(
    "la question à revoir est la moins réussie de toute la classe, quelle que soit la case",
    inRollback(async () => {
      const { detail, pupil } = await setup()
      await pupil([90], [{ 1: true, 2: true, 3: true }])
      await pupil([55], [{ 1: true, 2: false, 3: false }])
      await pupil([60], [{ 1: true, 2: false, 3: true }])

      expect((await detail()).weakestQuestion).toBe(2)
      const gold = await detail("gold")
      expect([gold.weakestQuestion, rates(gold)]).toEqual([2, [100, 100, 100]])
    }),
  )

  it(
    "à meilleur score égal, la session la plus récente compte pour les taux",
    inRollback(async () => {
      const { detail, pupil } = await setup()
      await pupil(
        [80, 80],
        [
          { 1: false, 2: true },
          { 1: true, 2: false },
        ],
      )

      expect(counts(await detail())).toEqual([
        [1, 1],
        [0, 1],
        [0, 0],
      ])
    }),
  )

  it(
    "les élèves par ordre alphabétique, jamais par score, chacun avec sa médaille",
    inRollback(async () => {
      const { detail, pupil } = await setup()
      await pupil([50, 67], [], "Koffi Progres")
      await pupil([55], [], "Awa Seule")
      await pupil([65, 50], [], "Jean Baisse")
      await pupil([58], [], "Zoé Achi")
      await pupil([58], [], "Yao Achi")
      await pupil([90, 100], [], "Marc Haut")
      await pupil([42], [], "Ali Pas-Encore")

      const result = await detail()
      expect(result.students.map((row) => [row.displayName, row.best, row.grade, row.badge])).toEqual([
        ["Yao Achi", 58, 12, "bronze"],
        ["Zoé Achi", 58, 12, "bronze"],
        ["Jean Baisse", 65, 13, "bronze"],
        ["Marc Haut", 100, 20, "diamond"],
        ["Ali Pas-Encore", 42, 8, "bronze"],
        ["Koffi Progres", 67, 13, "bronze"],
        ["Awa Seule", 55, 11, "bronze"],
      ])
      expect(names(await detail("bronze"))).toEqual(names(result).filter((name) => name !== "Marc Haut"))
    }),
  )

  it(
    "le jour du premier rendu est celui de la première session faite, quelle que soit la meilleure",
    inRollback(async () => {
      const { clock, detail, handIn, pupil } = await setup()
      const early = await pupil([], [], "Awa Tôt")
      await handIn(early.id, 40)
      clock.now = Date.UTC(2026, 9, 9, 22, 30)
      await handIn(early.id, 90)
      const late = await pupil([], [], "Koffi Tard")
      clock.now = Date.UTC(2026, 9, 12, 8)
      await handIn(late.id, 60)

      expect((await detail()).students.map((row) => [row.displayName, row.doneOn])).toEqual([
        ["Koffi Tard", "2026-10-12"],
        ["Awa Tôt", "2026-10-05"],
      ])
    }),
  )

  it(
    "un élève de deux classes : sa session du devoir de l'autre classe ne compte pas ici",
    inRollback(async () => {
      const { exercise, detail, handIn, pupil } = await setup()
      const twice = await pupil([60], [{ 1: false, 2: false }])
      const other = await create("classrooms")
      await join(other.id, twice.id)
      const elsewhere = await assignment(other.id, exercise.id)
      await handIn(twice.id, 100, { 1: true, 2: true }, { classroom_assignment_id: elsewhere.id })

      const result = await detail("bronze")
      expect(result).toMatchObject({ done: 1, present: 1, badgeCounts: { ...NONE, bronze: 1 }, students: [{ best: 60 }] })
      expect(result.trendCounts).toEqual({ progress: 0, flat: 0, decline: 0 })
      expect(counts(result)).toEqual([
        [0, 1],
        [0, 1],
        [0, 0],
      ])
      expect((await detail("diamond")).students).toEqual([])
      const there = await detail("diamond", { assignmentPublicId: elsewhere.public_id, classroomPublicId: other.public_id })
      expect(there.students.map((row) => row.best)).toEqual([100])
    }),
  )

  it(
    "une médaille gagnée par une autre classe ne se lit jamais ici (ADR-0097 §4.5)",
    inRollback(async () => {
      const { exercise, given, detail, handIn, pupil } = await setup()
      const twice = await pupil([])
      const other = await create("classrooms")
      await join(other.id, twice.id)
      await handIn(twice.id, 85, {}, { classroom_assignment_id: (await assignment(other.id, exercise.id)).id })
      // Une copie vide du devoir d'ici : aucune médaille.
      await done(twice.id, exercise.id, 0, { classroom_assignment_id: given.id })

      const result = await detail()
      expect(result.badgeCounts).toEqual({ ...NONE, none: 1 })
      expect(result.students.map((row) => row.badge)).toEqual(["none"])
    }),
  )

  it(
    "un devoir archivé, d'une autre classe ou inconnu n'a pas de détail",
    inRollback(async () => {
      const { classroom, given, essentialId } = await setup()
      const archived = await assignment(classroom.id, (await exerciseWith({ essential_id: essentialId })).id, { status: "archived" })
      const call = (classroomPublicId: string, assignmentPublicId: string) =>
        new ComprehensionDetailQuery().call({ classroomPublicId, assignmentPublicId, badge: null })

      expect(await call(classroom.public_id, archived.public_id)).toBeNull()
      expect(await call((await create("classrooms")).public_id, given.public_id)).toBeNull()
      expect(await call(classroom.public_id, "inconnue")).toBeNull()
    }),
  )

  it(
    "dix requêtes au plus, quel que soit le nombre d'élèves",
    inRollback(async () => {
      const { exercise, detail, pupil } = await setup()
      await deliverPack((await pupil([40, 90], [{ 1: false }, { 1: true }])).id, exercise.id, new Date())
      const few = (await queriesOf(() => detail())).statements.length
      for (let index = 0; index < 3; index++)
        await deliverPack((await pupil([50 + index, 95], [{ 1: true }, { 1: true, 3: true }])).id, exercise.id, new Date())

      const { result, statements } = await queriesOf(() => detail())
      expect(result.students).toHaveLength(4)
      expect(few).toBeLessThanOrEqual(10)
      expect(statements).toHaveLength(few)
    }),
  )

  it(
    "packDeliveredAt : copie rendue après la première remise ou faite hors ligne, rien d'autre",
    inRollback(async () => {
      const { exercise, detail, handIn, pupil } = await setup()
      const delivered = new Date(Date.UTC(2026, 9, 5, 7))
      const before = (ms: number): Date => new Date(delivered.getTime() - ms)
      const [marked, early, plain, offline] = [
        await pupil([], [], "Awa Zongo"),
        await pupil([], [], "Ben Yao"),
        await pupil([], [], "Cyr Xia"),
        await pupil([], [], "Dia Wane"),
      ]
      for (const { id } of [marked, early, offline]) await deliverPack(id, exercise.id, delivered)
      await handIn(marked.id, 60, {}, { started_at: before(HOUR), completed_at: delivered })
      await handIn(early.id, 60, {}, { completed_at: before(1000) })
      await handIn(plain.id, 60)
      const copy = { client_copy_id: randomUUID(), received_at: before(-DAY) }
      await handIn(offline.id, 60, {}, { started_at: before(2 * HOUR), completed_at: before(HOUR), ...copy })

      expect(new Map((await detail()).students.map((row) => [row.displayName, row.packDeliveredAt]))).toEqual(
        new Map([
          ["Awa Zongo", delivered],
          ["Ben Yao", null],
          ["Cyr Xia", null],
          ["Dia Wane", delivered],
        ]),
      )
    }),
  )
})

import { randomUUID } from "node:crypto"
import { db, jsonb } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import {
  type SessionResultProgress,
  SessionResultQuery,
  type SessionResultRow,
} from "#server/infrastructure/assessment/queries/session-result-query.ts"
import {
  assignment,
  attempt,
  badge,
  DAY,
  database,
  deliverPack,
  done,
  exerciseWith,
  gap as gapRow,
  join,
  kindQuestion,
  leave,
  MINUTE,
  pairs,
  publishedEssential,
  queriesOf,
  respond,
  type Session,
  session,
  student,
  update,
} from "./support.ts"

database()
const query = new SessionResultQuery()

async function result(on: Session, reveal = false): Promise<SessionResultRow> {
  const row = await query.call({ publicId: on.public_id, reveal })
  if (row === null) throw new Error("session introuvable")
  return row
}

async function setup() {
  const awa = await student(null, { first_name: "Awa", last_name: "Koné" })
  const essential = await publishedEssential()
  await update("essentials", essential.id, { name: "Division cellulaire" })
  const exercise = await exerciseWith({ essential_id: essential.id, title: "Méiose" }, 2)
  const [first, second] = exercise.questions
  if (!first || !second) throw new Error("deux questions attendues")
  await update("questions", first.id, { content: "Combien de cellules ?", explanation: "Quatre cellules filles." })
  for (const [number, question] of [first, second].entries())
    for (const [index, answer] of question.answers.entries())
      await update("answers", answer.id, { content: `Q${number + 1} proposition ${index + 1}` })

  // Chaque session se termine une minute après la précédente : l'ordre de fin est celui de création.
  let now = Date.UTC(2026, 10, 9, 8)
  const completed = (score: number, attributes: Parameters<typeof done>[3] = {}, studentId = awa.id) => {
    now += MINUTE
    return done(studentId, exercise.id, score, { completed_at: new Date(now), ...attributes })
  }
  const current = await completed(50)
  await attempt(current, { questionId: first.id, correct: false })
  await attempt(current, { questionId: second.id })
  // Une copie dont une question sur deux a une réponse : elle a une médaille et une note.
  const answered = async (...copy: Parameters<typeof completed>) => {
    const made = await completed(...copy)
    await attempt(made, { questionId: first.id })
    return made
  }
  const score = (value: number) => update("exercise_sessions", current.id, { score_percent: value })
  return { awa, essential, exercise, first, second, current, completed, answered, score }
}

/** Une copie de l'élève sur un exercice sans question ; les questions s'ajoutent avant la copie. */
async function copyOf(studentId: number, exerciseId: number, score = 0): Promise<Session> {
  return done(studentId, exerciseId, score)
}

describe("SessionResultQuery : le résultat", () => {
  it(
    "exercice, fiche, élève, score, note, maîtrise et médaille ; session inconnue : null",
    inRollback(async () => {
      const { awa, essential, exercise, current } = await setup()
      const { slug } = await db().selectFrom("courses").where("id", "=", essential.course_id).select("slug").executeTakeFirstOrThrow()

      expect(await result(current)).toMatchObject({
        sessionPublicId: current.public_id,
        studentId: awa.id,
        studentName: "Awa Koné",
        exercise: { publicId: exercise.public_id, title: "Méiose", statementBlocks: null },
        essential: { slug: essential.slug, name: "Division cellulaire", courseSlug: slug },
        courseSlug: slug,
        scorePercent: 50,
        gradeOn20: 10,
        correctCount: 1,
        questionCount: 2,
        mastery: "fragile",
        badgeLevel: "bronze",
        earnedNow: false,
        progress: null,
        gapOutcome: null,
        completedAt: current.completed_at,
        receivedAt: null,
        packDeliveredAt: null,
      })
      expect(await query.call({ publicId: "inconnue", reveal: true })).toBeNull()

      const blocks = [{ type: "table", headers: ["a", "b"], rows: [["1", "2"]] }]
      await update("exercises", exercise.id, { statement_blocks: jsonb(blocks) })
      expect((await result(current)).exercise.statementBlocks).toEqual(blocks)
    }),
  )

  it(
    "la médaille de cette session, pas celle que l'élève détient sur l'exercice",
    inRollback(async () => {
      const { first, current, completed, score } = await setup()
      await score(90)
      expect(await result(current)).toMatchObject({ badgeLevel: "gold", mastery: "acquired", gradeOn20: 18 })

      await badge(current, "gold")
      const again = await completed(20)
      await attempt(again, { questionId: first.id, correct: false })
      expect(await result(again)).toMatchObject({ badgeLevel: "bronze", earnedNow: false })
    }),
  )

  it(
    "copie vide ou sans tentative : aucune médaille ; une réponse parmi des vides, ou une question du cahier : Bronze",
    inRollback(async () => {
      const { awa, first, second, completed } = await setup()
      const blank = await completed(0)
      const { id: emptied } = await respond(blank, first.id, { unanswered: true })
      await respond(blank, second.id, { unanswered: true })
      expect(await result(blank)).toMatchObject({ badgeLevel: null, earnedNow: false })
      expect((await result(await completed(0))).badgeLevel).toBeNull()
      await db().deleteFrom("question_attempts").where("id", "=", emptied).execute()
      await attempt(blank, { questionId: first.id, correct: false })
      expect((await result(blank)).badgeLevel).toBe("bronze")

      const exercise = await exerciseWith({}, 0)
      const notebook = await kindQuestion(exercise.id, "notebook", [])
      const copy = await copyOf(awa.id, exercise.id)
      await respond(copy, notebook.id, { unanswered: true })
      expect((await result(copy)).badgeLevel).toBe("bronze")
    }),
  )

  it(
    "« nouvelle médaille » : enregistrée par cette session et score à 10/20 affiché, 47 % non, 48 % oui",
    inRollback(async () => {
      const { current, completed, score } = await setup()
      expect((await result(current)).earnedNow).toBe(false)
      const { id } = await badge(current, "bronze")
      const read = async (value: number) => {
        await score(value)
        const { gradeOn20, badgeLevel, earnedNow } = await result(current)
        return [gradeOn20, badgeLevel, earnedNow]
      }
      expect([await read(20), await read(47), await read(48)]).toEqual([
        [4, "bronze", false],
        [9, "bronze", false],
        [10, "bronze", true],
      ])

      await update("exercise_badges", id, { exercise_session_id: (await completed(100)).id })
      expect((await result(current)).earnedNow).toBe(false)
    }),
  )

  it(
    "exercice de toute la leçon : pas de notion, le cours ; appréciation : une question sans tentative est à revoir",
    inRollback(async () => {
      const { awa, essential, second, current } = await setup()
      const lesson = await exerciseWith({ essential_id: null, course_id: essential.course_id }, 1)
      const copy = await copyOf(awa.id, lesson.id)
      await attempt(copy, { correct: false })
      const { courseSlug } = await result(current)
      expect(await result(copy)).toMatchObject({ essential: null, courseSlug, studentName: "Awa Koné", gapOutcome: null })

      await db().deleteFrom("question_attempts").where("question_id", "=", second.id).execute()
      const { appreciation } = await result(current)
      expect(appreciation.weakNumbers).toEqual([1, 2])
      expect(appreciation.isReview).toBe(true)
    }),
  )
})

describe("SessionResultQuery : la correction", () => {
  const seen = (answers: { content: string; selected: boolean; correct: boolean | null }[] | undefined) =>
    answers?.map((answer) => [answer.content, answer.selected, answer.correct])

  it(
    "sans reveal : verdict, explication et seules propositions cochées, sans lire correct",
    inRollback(async () => {
      const { first, current } = await setup()
      const { result: row, statements } = await queriesOf(() => result(current))

      expect(row.review).toMatchObject([
        { id: first.id, number: 1, content: "Combien de cellules ?", explanation: "Quatre cellules filles.", correct: false },
        { number: 2, correct: true, explanation: null },
      ])
      expect(row.review.map((question) => seen(question.answers))).toEqual([
        [["Q1 proposition 2", true, null]],
        [["Q2 proposition 1", true, null]],
      ])
      const onAnswers = statements.filter((sql) => sql.includes('from "answers"'))
      expect(onAnswers).not.toHaveLength(0)
      expect(onAnswers.filter((sql) => sql.includes("correct"))).toEqual([])
    }),
  )

  it(
    "avec reveal : toutes les propositions dans l'ordre, cochées et justes marquées",
    inRollback(async () => {
      const { current } = await setup()
      const { review } = await result(current, true)

      expect(seen(review[0]?.answers)).toEqual([
        ["Q1 proposition 1", false, true],
        ["Q1 proposition 2", true, false],
        ["Q1 proposition 3", false, false],
        ["Q1 proposition 4", false, false],
      ])
      expect(review[1]?.answers.map((answer) => [answer.selected, answer.correct])).toEqual([
        [true, true],
        [false, false],
        [false, false],
        [false, false],
      ])
    }),
  )

  it(
    "sans tentative : ni verdict ni proposition ; laissée vide : unanswered, et fausse (UDR-0138)",
    inRollback(async () => {
      const { first, second, current, completed } = await setup()
      await db().deleteFrom("question_attempts").where("question_id", "=", second.id).execute()
      expect((await result(current)).review[1]).toMatchObject({ correct: null, answers: [], unanswered: false })

      const copy = await completed(50)
      await attempt(copy, { questionId: first.id })
      await respond(copy, second.id, { unanswered: true })
      expect((await result(copy)).review).toMatchObject([
        { correct: true, unanswered: false },
        { correct: false, unanswered: true, answers: [] },
      ])
    }),
  )

  it(
    "réponse rédigée et cahier : corrigé type et grille seulement avec reveal (ADR-0115)",
    inRollback(async () => {
      const { awa } = await setup()
      const exercise = await exerciseWith({}, 0)
      for (const type of ["written", "notebook"])
        await kindQuestion(exercise.id, type, [], { explanation: `Corrigé ${type}`, criteria: ["Cite le noyau"], points: 2 })
      const copy = await copyOf(awa.id, exercise.id)

      const hidden = { explanation: null, criteria: [] }
      expect((await result(copy)).review).toMatchObject([hidden, hidden])
      expect((await result(copy, true)).review).toMatchObject([
        { explanation: "Corrigé written", criteria: ["Cite le noyau"] },
        { explanation: "Corrigé notebook", criteria: ["Cite le noyau"] },
      ])
    }),
  )

  it(
    "choix dans une liste : la proposition choisie seule ; avec reveal, la juste est marquée",
    inRollback(async () => {
      const { awa } = await setup()
      const exercise = await exerciseWith({}, 0)
      const wrong = { content: "Mauvaise", correct: false }
      const select = await kindQuestion(exercise.id, "select", ["Bonne", wrong, { content: "Autre", correct: false }])
      const copy = await copyOf(awa.id, exercise.id)
      await respond(copy, select.id, { selected_answer_ids: select.ids.slice(1, 2) })

      expect(seen((await result(copy)).review[0]?.answers)).toEqual([["Mauvaise", true, null]])
      const shown = (await result(copy, true)).review[0]
      expect(seen(shown?.answers)).toEqual([
        ["Bonne", false, true],
        ["Mauvaise", true, false],
        ["Autre", false, false],
      ])
      expect(shown?.blankSolutions).toEqual([])
    }),
  )

  it(
    "nouveaux types : la réponse de l'élève ; la solution et la marge s'ajoutent avec reveal (ADR-0091)",
    inRollback(async () => {
      const { awa } = await setup()
      const exercise = await exerciseWith({}, 0)
      const blank = await kindQuestion(exercise.id, "fill_blank", ["Abidjan"])
      const number = await kindQuestion(exercise.id, "numeric", ["3,5"], { numeric_tolerance: 0.1 })
      const steps = await kindQuestion(exercise.id, "ordering", ["A", "B", "C"])
      const match = await kindQuestion(exercise.id, "matching", pairs(["a", "1"], ["b", "2"], ["c", "3"]))
      const copy = await copyOf(awa.id, exercise.id)
      await respond(copy, blank.id, { response_text: "Abidjn" })
      await respond(copy, number.id, { response_text: "3,7" })
      await respond(copy, steps.id, { selected_answer_ids: steps.ids.toReversed() })
      const [one = 0, two = 0, three = 0] = match.ids
      await respond(copy, match.id, { selected_answer_ids: [two, three, one] })

      const { result: hidden, statements } = await queriesOf(() => result(copy))
      const answered = [
        { kindName: "fill_blank", responseText: "Abidjn" },
        { kindName: "numeric", responseText: "3,7" },
        { kindName: "ordering", answers: ["C", "B", "A"].map((content) => ({ id: null, content, selected: true, correct: null })) },
        {
          kindName: "matching",
          pairs: [
            { left: "a", right: "2" },
            { left: "b", right: "3" },
            { left: "c", right: "1" },
          ],
        },
      ]
      expect(hidden.review).toMatchObject(answered)
      expect(hidden.review.map((question) => [question.solution, question.numericTolerance])).toEqual(Array(4).fill([[], null]))
      // Hors reveal, des trous et du nombre, seul le nombre de cases se lit.
      expect(statements.filter((sql) => /numeric_tolerance|"correct".*from "answers"/.test(sql))).toEqual([])
      expect(JSON.stringify(hidden)).not.toContain("Abidjan")

      const { review } = await result(copy, true)
      expect(review).toMatchObject(answered)
      expect(review.map((question) => question.solution)).toEqual([["Abidjan"], ["3,5"], ["A", "B", "C"], ["a → 1", "b → 2", "c → 3"]])
      expect(review[1]?.numericTolerance).toBe(0.1)
    }),
  )

  it(
    "un relier sans tentative n'a aucune paire de l'élève",
    inRollback(async () => {
      const { awa } = await setup()
      const exercise = await exerciseWith({}, 0)
      await kindQuestion(exercise.id, "matching", pairs(["a", "1"], ["b", "2"]))

      const { review } = await result(await copyOf(awa.id, exercise.id), true)
      expect(review).toMatchObject([{ pairs: [], correct: null, solution: ["a → 1", "b → 2"] }])
    }),
  )
})

describe("SessionResultQuery : les points et les cases", () => {
  async function multiBlank(studentId: number) {
    const exercise = await exerciseWith({}, 0)
    const numeric = await kindQuestion(exercise.id, "numeric", ["3", { content: "4", blank: 1 }], { points: 2, unit: "cm" })
    const select = await kindQuestion(exercise.id, "select", [
      "mange",
      { content: "dort", correct: false },
      { content: "sort", blank: 1 },
      { content: "boit", correct: false, blank: 1 },
    ])
    const copy = await done(studentId, exercise.id, 50)
    const half = { blank_results: [true, false] }
    await respond(copy, numeric.id, { response_text: "3 ; 5", blank_responses: ["3", "5"], ...half })
    const chosen = [select.ids[0] ?? 0, select.ids[3] ?? 0]
    await respond(copy, select.id, { selected_answer_ids: chosen, blank_responses: ["mange", "boit"], ...half })
    return { copy, numeric, select }
  }

  it(
    "earned et graded des seules questions corrigées, manual du rédigé, weighted avec un poids",
    inRollback(async () => {
      const { awa, current } = await setup()
      const exercise = await exerciseWith({}, 0)
      const good = await kindQuestion(exercise.id, "fill_blank", ["Abidjan"])
      const bad = await kindQuestion(exercise.id, "numeric", ["3,5"], { points: 2.5 })
      await kindQuestion(exercise.id, "written", [], { points: 1.5 })
      const copy = await copyOf(awa.id, exercise.id, 30)
      await respond(copy, good.id, { correct: true, response_text: "Abidjan" })
      await respond(copy, bad.id, { response_text: "9" })

      expect((await result(copy)).points).toEqual({ earned: 1, graded: 3.5, manual: 1.5, weighted: true })
      const plain = await result(current)
      expect(plain.points).toEqual({ earned: 1, graded: 2, manual: 0, weighted: false })
      expect(plain.review.map((question) => [question.isMultiBlank, question.blankResults, question.share])).toEqual([
        [false, [], 0],
        [false, [], 1],
      ])
    }),
  )

  it(
    "plusieurs cases : réponse et verdict de chaque case, points en fractions, indice ouvert ; solutions avec reveal",
    inRollback(async () => {
      const { awa } = await setup()
      const { copy, numeric } = await multiBlank(awa.id)
      await update("exercise_sessions", copy.id, { hinted_question_ids: [numeric.id] })

      const row = await result(copy)
      expect(row.review).toMatchObject([
        { blankResponses: ["3", "5"], blankResults: [true, false], isMultiBlank: true, hinted: true, earnedPoints: 1, blankSolutions: [] },
        { hinted: false, share: 0.5, earnedPoints: 0.5 },
      ])
      // 1 point sur 2 et 0,5 point sur 1 : 1,5 point sur 3.
      expect(row.points).toEqual({ earned: 1.5, graded: 3, manual: 0, weighted: true })
      expect((await result(copy, true)).review.map((question) => question.blankSolutions)).toEqual([
        [["3"], ["4"]],
        [["mange"], ["sort"]],
      ])
    }),
  )

  it(
    "plusieurs cases laissées vides : toujours plusieurs cases, et 0 point",
    inRollback(async () => {
      const { awa } = await setup()
      const { copy, numeric } = await multiBlank(awa.id)
      await db().deleteFrom("question_attempts").where("exercise_session_id", "=", copy.id).execute()
      await respond(copy, numeric.id, { unanswered: true })

      const empty = { isMultiBlank: true, blanks: 2, share: 0 }
      for (const reveal of [true, false]) expect((await result(copy, reveal)).review).toMatchObject([empty, empty])
      expect((await result(copy, true)).review[0]?.blankSolutions).toEqual([["3"], ["4"]])
    }),
  )
})

describe("SessionResultQuery : le progrès (UDR-0073)", () => {
  const progressOf = async (on: Session) => (await result(on)).progress
  const grades = (progress: SessionResultProgress | null) =>
    progress && [progress.trend, progress.firstGrade, progress.bestGrade, progress.currentGrade]

  it(
    "null à la première session ; 30, 90 puis 40 : déclin sur la troisième, progrès sur la deuxième rouverte",
    inRollback(async () => {
      const { current, answered, score } = await setup()
      await score(30)
      const [second, third] = [await answered(90), await answered(40)]

      expect(await progressOf(current)).toBeNull()
      expect(grades(await progressOf(second))).toEqual(["progress", 6, 18, 18])
      expect(grades(await progressOf(third))).toEqual(["decline", 6, 18, 8])
    }),
  )

  it(
    "la médaille et la note de chaque session ; une copie vide n'a ni l'une ni l'autre",
    inRollback(async () => {
      const { first, completed, score } = await setup()
      await score(30)
      const blank = await completed(90)
      expect(await progressOf(blank)).toMatchObject({ currentMedal: null, medalDebut: false })
      expect(grades(await progressOf(blank))).toEqual(["progress", 6, 6, null])

      await attempt(blank, { questionId: first.id })
      expect(await progressOf(blank)).toMatchObject({ currentMedal: "gold", medalDebut: false })
    }),
  )

  it(
    "medalDebut : la première médaille de l'élève sur l'exercice est celle de cette session",
    inRollback(async () => {
      const { current, first, completed } = await setup()
      await db().deleteFrom("question_attempts").where("exercise_session_id", "=", current.id).execute()
      const copy = await completed(90)
      await attempt(copy, { questionId: first.id })

      expect(await progressOf(copy)).toMatchObject({ currentMedal: "gold", medalDebut: true })
    }),
  )

  it(
    "sans écart de 10 points : stagnant sous la maîtrise, stable au-dessus",
    inRollback(async () => {
      const { answered, score } = await setup()
      await score(60)
      const again = await answered(60)
      expect(grades(await progressOf(again))).toEqual(["stagnant", 12, 12, 12])

      await score(80)
      await update("exercise_sessions", again.id, { score_percent: 80 })
      expect(grades(await progressOf(again))).toEqual(["stable", 16, 16, 16])
    }),
  )

  it(
    "à la même heure de fin, l'id départage, et la session suivante ne compte pas",
    inRollback(async () => {
      const { current, answered, score } = await setup()
      const later = await answered(90, { completed_at: current.completed_at })
      // Écrite après l'autre : sans tri par id, la base la rendrait en second.
      await score(30)

      expect(await progressOf(current)).toBeNull()
      expect(grades(await progressOf(later))).toEqual(["progress", 6, 18, 18])
    }),
  )

  it(
    "ni commencée, ni abandonnée, ni autre élève, ni autre exercice ; deux devoirs de deux classes, un seul historique",
    inRollback(async () => {
      const { awa, essential, exercise, first, current, answered, score } = await setup()
      await score(30)
      const classroomAssignment = async () => (await assignment((await create("classrooms")).id, exercise.id)).id
      await update("exercise_sessions", current.id, { classroom_assignment_id: await classroomAssignment() })
      const knowledge_gap_id = (await gapRow(awa.id, essential.id)).id
      // À 100, chacune changerait la meilleure note si elle comptait.
      await answered(100, { status: "abandoned" })
      await answered(100, { status: "abandoned", knowledge_gap_id })
      await session(awa.id, exercise.id, { knowledge_gap_id })
      await answered(100, {}, (await student()).id)
      const elsewhere = await exerciseWith({ essential_id: essential.id })
      await attempt(await done(awa.id, elsewhere.id, 100, { completed_at: current.completed_at }), { questionId: first.id })

      expect(grades(await progressOf(await answered(90, { classroom_assignment_id: await classroomAssignment() })))).toEqual([
        "progress",
        6,
        18,
        18,
      ])
    }),
  )

  it(
    "la remédiation compte : 25, 75, 25, 75 puis 50, le meilleur 15/20 reste",
    inRollback(async () => {
      const { awa, essential, answered, score } = await setup()
      await score(25)
      const knowledge_gap_id = (await gapRow(awa.id, essential.id)).id
      const second = await answered(75, { knowledge_gap_id })
      const third = await answered(25)
      await answered(75, { knowledge_gap_id })
      const fifth = await answered(50)

      expect(second.kind).toBe("remediation")
      expect(grades(await progressOf(second))).toEqual(["progress", 5, 15, 15])
      expect(grades(await progressOf(third))).toEqual(["decline", 5, 15, 5])
      expect(grades(await progressOf(fifth))).toEqual(["decline", 5, 15, 10])
    }),
  )

  it(
    "autant de requêtes, quel que soit le nombre de sessions",
    inRollback(async () => {
      const { first, second, current, completed } = await setup()
      for (const score of [30, 60, 90, 40]) await completed(score)
      const latest = await completed(70)
      for (const { id } of [first, second]) await attempt(latest, { questionId: id })

      const count = async (on: Session) => (await queriesOf(() => result(on))).statements.length
      expect(await count(latest)).toBeLessThanOrEqual(await count(current))
    }),
  )
})

describe("SessionResultQuery : l'effet sur la fiche (ADR-0101)", () => {
  async function gaps() {
    const base = await setup()
    const { awa, essential, completed } = base
    const openedBy = (on: Session) => gapRow(awa.id, essential.id, { source_session_id: on.id })
    const lift = (id: number, by: Session, status = "remediated") =>
      update("knowledge_gaps", id, { status, resolved_at: new Date(), resolved_by_session_id: by.id })
    const outcome = async (on: Session) => (await result(on)).gapOutcome
    const failed = await completed(30)
    const gap = await openedBy(failed)
    return { ...base, failed, gap, openedBy, lift, outcome }
  }

  it(
    "opened pour la session qui l'a ouverte, même relue après sa levée ; lifted pour celle qui l'a levée, seule ou en remédiation",
    inRollback(async () => {
      const { current, completed, failed, gap, openedBy, lift, outcome } = await gaps()
      expect(await outcome(current)).toBeNull()
      expect(await outcome(failed)).toBe("opened")

      const lifting = await completed(80, { knowledge_gap_id: gap.id })
      await lift(gap.id, lifting)
      expect([await outcome(failed), await outcome(lifting)]).toEqual(["opened", "lifted"])

      const other = await openedBy(await completed(20))
      const alone = await completed(90)
      await lift(other.id, alone, "self_corrected")
      expect(await outcome(alone)).toBe("lifted")
    }),
  )

  it(
    "still_pending pour une remédiation qui la laisse à revoir ; null quand une autre session l'a levée ; une requête",
    inRollback(async () => {
      const { completed, gap, lift, outcome } = await gaps()
      const short = await completed(60, { knowledge_gap_id: gap.id })
      const { result: read, statements } = await queriesOf(() => outcome(short))
      expect(read).toBe("still_pending")
      expect(statements.filter((sql) => sql.includes('from "knowledge_gaps"'))).toHaveLength(1)

      await lift(gap.id, await completed(90, { knowledge_gap_id: gap.id }))
      expect(await outcome(short)).toBeNull()
    }),
  )
})

describe("SessionResultQuery#teachesStudent", () => {
  it(
    "seulement une classe active de l'enseignant, dans son établissement courant, où l'élève est encore inscrit",
    inRollback(async () => {
      const awa = await student()
      const [classroom, other] = [await create("classrooms"), await create("classrooms")]
      await join(classroom.id, awa.id, { primary: true })
      const teacherOf = async (classroomId: number) => {
        const { id } = await create("users", { role: "teacher" })
        await create("teacher_classrooms", { teacher_id: id, classroom_id: classroomId })
        return id
      }
      const teacherId = await teacherOf(classroom.id)
      const teaches = (input: { teacherId?: number; schoolId?: number } = {}) =>
        query.teachesStudent({ studentId: awa.id, teacherId, schoolId: classroom.school_id, ...input })

      expect(await teaches()).toBe(true)
      expect(await teaches({ teacherId: await teacherOf(other.id), schoolId: other.school_id })).toBe(false)
      // ADR-0094 §10 : lu depuis un autre de ses établissements, l'élève n'est pas le sien.
      expect(await teaches({ schoolId: other.school_id })).toBe(false)

      await update("classrooms", classroom.id, { status: "archived", archived_at: new Date() })
      expect(await teaches()).toBe(false)
      await update("classrooms", classroom.id, { status: "active", archived_at: null })
      await leave(awa.id)
      expect(await teaches()).toBe(false)
    }),
  )
})

describe("SessionResultQuery : packDeliveredAt (UDR-0170 §3.8)", () => {
  const delivered = new Date(Date.UTC(2026, 10, 10, 9))
  const later = (ms: number): Date => new Date(delivered.getTime() + ms)

  it(
    "la première remise du corrigé, pour une copie de devoir rendue ensuite ou faite hors ligne",
    inRollback(async () => {
      const { awa, exercise, current } = await setup()
      const packOf = async (completedAt: Date, attributes: Parameters<typeof done>[3] = {}) => {
        const { id } = await assignment((await create("classrooms")).id, exercise.id)
        const times = { classroom_assignment_id: id, started_at: new Date(completedAt.getTime() - 60 * MINUTE), completed_at: completedAt }
        return (await result(await done(awa.id, exercise.id, 50, { ...times, ...attributes }))).packDeliveredAt
      }
      await deliverPack((await student()).id, exercise.id, delivered)
      expect(await packOf(later(60 * MINUTE))).toBeNull()

      await deliverPack(awa.id, exercise.id, delivered)
      expect(await packOf(delivered)).toEqual(delivered)
      expect(await packOf(later(10 * MINUTE))).toEqual(delivered)
      expect(await packOf(later(-DAY), { client_copy_id: randomUUID(), received_at: later(DAY) })).toEqual(delivered)
      expect(await packOf(later(-1000))).toBeNull()
      expect((await result(current)).packDeliveredAt).toBeNull()
    }),
  )
})

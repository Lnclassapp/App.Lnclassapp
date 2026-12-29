import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { ExerciseModel } from "#contracts/assessment/exercises.ts"
import routes from "#server/api/assessment/exercises.routes.ts"
import {
  assignment,
  done,
  exerciseWith,
  image,
  kindQuestion,
  pairs,
  publishedEssential,
  recordMedal,
  treated,
  update,
} from "../../../assessment/queries/support.ts"
import { teacherOf } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { opened, pupilElsewhere } from "./copies-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
afterEach(() => vi.useRealTimers())

const path = ({ public_id }: { public_id: string }) => `/api/exercises/${public_id}`
const read = async (client: Client, exercise: { public_id: string }) => (await client.get<ExerciseModel>(path(exercise))).json
const setup = async () => {
  const set = await opened({ title: "Méiose", statement: "Deux divisions successives.", exercise_type: "evaluation" })
  await update("questions", set.exercise.questions[0]?.id ?? 0, { explanation: "La méiose compte deux divisions." })
  return set
}

describe("la feuille", () => {
  it(
    "l'élève lit le sujet et les questions, sans la moindre trace de la correction",
    inRollback(async () => {
      const { exercise, client } = await setup()
      const { status, json, text } = await client.get<ExerciseModel>(path(exercise))
      expect(status).toBe(200)
      expect(json).toMatchObject({
        publicId: exercise.public_id,
        title: "Méiose",
        type: "evaluation",
        statement: "Deux divisions successives.",
        statementBlocks: [],
        figure: null,
        scale: null,
        status: null,
        targets: null,
        progress: { startedSessionPublicId: null, isDone: false, best: null, resumeAt: null },
      })
      expect(json.questions.map(({ number, kind, type, answers }) => [number, kind, type, answers.length])).toEqual([
        [1, "choice", "single_choice", 4],
        [2, "choice", "single_choice", 4],
      ])
      for (const question of json.questions) {
        expect(question.correction).toBeNull()
        expect(question.answers.map(({ correct }) => correct)).toEqual([null, null, null, null])
      }
      expect(text).not.toMatch(/La méiose compte|"id"|"correct":(true|false)/)
    }),
  )

  it(
    "l'enseignant et l'équipe lisent les bonnes réponses et l'explication ; l'élève qui suit, non",
    inRollback(async () => {
      const { exercise, client } = await setup()
      for (const role of ["team", "teacher"] as const) {
        const { questions, progress } = await read(await signInAs(role), exercise)
        expect(progress).toBeNull()
        expect(questions.flatMap(({ answers }) => answers).filter(({ correct }) => correct)).toHaveLength(2)
        expect(questions[0]?.correction?.explanation).toBe("La méiose compte deux divisions.")
      }
      expect((await client.get(path(exercise))).text).not.toMatch(/La méiose compte|"correct":true/)
    }),
  )

  it(
    "les autres types : la solution pour l'enseignant ; l'énoncé, les étapes et les colonnes pour l'élève",
    inRollback(async () => {
      const { exercise, client } = await setup()
      await kindQuestion(exercise.id, "fill_blank", ["Yamoussoukro"], { content: "La capitale est ___ ." })
      await kindQuestion(exercise.id, "numeric", ["42,75"], { content: "Combien ?", numeric_tolerance: "0.25", unit: "cm" } as never)
      await kindQuestion(exercise.id, "ordering", ["Prophase", "Métaphase", "Anaphase"])
      await kindQuestion(exercise.id, "matching", pairs(["Gauche1", "Droite1"], ["Gauche2", "Droite2"], ["Gauche3", "Droite3"]))
      await kindQuestion(exercise.id, "written", [], { criteria: ["Je cite"], starter: "Je pense que", explanation: "Corrigé." } as never)

      const seen = await read(await signInAs("teacher"), exercise)
      expect(seen.questions.slice(2).map(({ correction }) => correction)).toMatchObject([
        { answers: [{ content: "Yamoussoukro" }] },
        { answers: [{ content: "42,75" }], numericTolerance: 0.25 },
        { answers: [{ content: "Prophase" }, { content: "Métaphase" }, { content: "Anaphase" }] },
        { answers: [{ content: "Gauche1", matchContent: "Droite1" }, { matchContent: "Droite2" }, { matchContent: "Droite3" }] },
        { criteria: ["Je cite"], explanation: "Corrigé." },
      ])

      const { json, text } = await client.get<ExerciseModel>(path(exercise))
      const [, , blank, numeric, ordering, matching, written] = json.questions
      expect(blank).toMatchObject({ content: "La capitale est ___ .", answers: [], items: [] })
      expect(numeric).toMatchObject({ unit: "cm" })
      expect(ordering?.items.map(({ content }) => content).sort()).toEqual(["Anaphase", "Métaphase", "Prophase"])
      expect(ordering?.items.map(({ content }) => content)).not.toEqual(["Prophase", "Métaphase", "Anaphase"])
      expect(matching?.prompts).toEqual(["Gauche1", "Gauche2", "Gauche3"])
      expect(matching?.items.map(({ content }) => content)).not.toEqual(["Droite1", "Droite2", "Droite3"])
      expect(written).toMatchObject({ starter: "Je pense que", correction: null })
      expect(text).not.toMatch(/Yamoussoukro|42,75|0\.25|Je cite|Corrigé/)
    }),
  )

  it(
    "l'image d'une question, et le barème seulement si une question ne vaut pas 1 point",
    inRollback(async () => {
      const { exercise, client } = await setup()
      const [first, second] = exercise.questions
      const { public_id } = await image(first?.id ?? 0, "Une pile")
      await update("questions", second?.id ?? 0, { points: "1.5" } as never)
      const { questions, scale } = await read(client, exercise)
      expect(questions[0]?.image).toEqual({ publicId: public_id, alt: "Une pile", width: 64, height: 48 })
      expect(scale).toBe(2.5)
    }),
  )
})

describe("l'élève", () => {
  it(
    "sa copie en cours, puis sa copie rendue, sa meilleure note et sa médaille",
    inRollback(async () => {
      const { exercise, student, client, start } = await setup()
      const copy = await start()
      expect((await read(client, exercise)).progress).toMatchObject({ startedSessionPublicId: copy.public_id, isDone: false })
      await update("exercise_sessions", copy.id, { status: "abandoned" })

      const medals = []
      // Une copie vide n'enregistre aucune médaille ; la meilleure est celle enregistrée, jamais recalculée du score.
      for (const score of [0, 40, 68, 85, 40]) {
        const rendered = await (score > 0 ? treated : done)(student.id, exercise.id, score, {
          completed_at: new Date(Date.now() - 86_400_000),
        })
        if (score > 0) await recordMedal(rendered)
        const { progress } = await read(client, exercise)
        expect(progress?.isDone).toBe(true)
        medals.push(progress?.best)
      }
      expect(medals).toEqual([
        { gradeOn20: null, level: null },
        { gradeOn20: 8, level: "bronze" },
        { gradeOn20: 14, level: "silver" },
        { gradeOn20: 17, level: "gold" },
        { gradeOn20: 17, level: "gold" },
      ])
    }),
  )

  it(
    "trois copies d'affilée : l'heure de reprise",
    inRollback(async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-28T10:25:00Z") })
      const { exercise, student, client } = await setup()
      for (const minute of [0, 10, 20])
        await done(student.id, exercise.id, 50, { completed_at: new Date(`2026-10-28T10:${String(minute).padStart(2, "0")}:00Z`) })
      expect((await read(client, exercise)).progress?.resumeAt).toBe("2026-10-28T10:50:00.000Z")
    }),
  )
})

describe("l'enseignant assigne depuis la page", () => {
  it(
    "une ligne par classe du niveau et de la série, avec son assignation",
    inRollback(async () => {
      const { exercise, classroom } = await setup()
      const { level_id, series_id, school_id } = classroom
      await update("classrooms", classroom.id, { name: "Tle D 2" })
      const other = await create("classrooms", { level_id, series_id, school_id, name: "Tle D 1" })
      const elsewhere = await create("classrooms", { school_id, name: "Tle C 1" })
      const teacher = await teacherOf({ school: { id: school_id }, classrooms: [elsewhere, classroom, other] })
      const { public_id } = await assignment(classroom.id, exercise.id, { assignable_type: "Exercise" })

      const { targets, status } = await read(await clientFor(teacher), exercise)
      expect(status).toBeNull()
      expect(targets?.classrooms.map(({ name, assignmentPublicId }) => [name, assignmentPublicId])).toEqual([
        ["Tle D 1", null],
        ["Tle D 2", public_id],
      ])
    }),
  )

  it(
    "sans classe du niveau, aucune ligne ; l'équipe n'a pas la carte, mais le statut",
    inRollback(async () => {
      const { exercise } = await setup()
      const { targets } = await read(await signInAs("teacher"), exercise)
      expect(targets?.classrooms).toEqual([])
      expect(targets?.level).toBeTruthy()
      expect(await read(await signInAs("team"), exercise)).toMatchObject({ targets: null, status: "published" })
    }),
  )
})

describe("qui ouvre l'exercice", () => {
  it(
    "brouillon, archivé ou sous une fiche en brouillon : 404 à l'élève et à l'enseignant ; l'équipe lit",
    inRollback(async () => {
      const { exercise, client } = await setup()
      const teacher = await signInAs("teacher")
      const team = await signInAs("team")
      const hidden = [
        await exerciseWith({ essential_id: exercise.essential_id, status: "draft" }),
        await exerciseWith({ essential_id: exercise.essential_id, status: "archived" }),
        await exerciseWith({ essential_id: (await publishedEssential({ course_id: exercise.course_id, status: "draft" })).id }),
      ]
      for (const one of hidden) {
        for (const reader of [client, teacher])
          expect(await reader.get(path(one))).toMatchObject({ status: 404, json: { error: "not_found" } })
        expect((await read(team, one)).status).toBe(one.status)
      }
    }),
  )

  it(
    "un exercice de toute la leçon n'a pas de fiche ; un élève d'un autre niveau reçoit 404",
    inRollback(async () => {
      const { exercise, client } = await setup()
      const lesson = await exerciseWith({ essential_id: null, course_id: exercise.course_id, title: "Bilan du chapitre" })
      for (const reader of [client, await signInAs("teacher"), await signInAs("team")])
        expect(await read(reader, lesson)).toMatchObject({ title: "Bilan du chapitre", essential: null })
      const stranger = await clientFor(await pupilElsewhere())
      for (const one of [lesson, exercise]) expect((await stranger.get(path(one))).status).toBe(404)
    }),
  )

  it(
    "sans question, la feuille est vide ; un exercice inconnu répond 404, un visiteur 401",
    inRollback(async () => {
      const empty = await exerciseWith({ status: "draft" }, 0)
      expect((await read(await signInAs("team"), empty)).questions).toEqual([])
      await expectRights("GET /api/exercises/inconnu", { visitor: 401, student: 404, teacher: 404, team: 404 })
    }),
  )
})

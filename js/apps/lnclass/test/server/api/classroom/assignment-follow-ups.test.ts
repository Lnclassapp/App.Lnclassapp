import { createHash } from "node:crypto"
import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { RevealAnswersPolicy } from "@lnclass/domain/assessment/policies/reveal-answers-policy"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import type { AssignmentFollowUpModel } from "#contracts/classroom/assignment-follow-ups.ts"
import routes from "#server/api/classroom/assignment-follow-ups.routes.ts"
import { plainText } from "#server/api/classroom/question-text.ts"
import { ComprehensionDetailQuery } from "#server/infrastructure/assessment/queries/comprehension-detail-query.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"
import { gap, kindQuestion, leave, session, update } from "../../../assessment/queries/support.ts"
import { teacherOf } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, events, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { assignTo, clock, studentOf } from "./assigning-support.ts"
import { assignedClassroom, october, withQuiz, withRemediation } from "./follow-up-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
beforeEach(() => clock("2026-10-12T09:00:00Z"))
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const read = async (client: Client, path: string): Promise<AssignmentFollowUpModel> => {
  const { status, json } = await client.get<AssignmentFollowUpModel>(path)
  expect(status, path).toBe(200)
  return json
}
const names = ({ students }: AssignmentFollowUpModel) => students.map(({ displayName }) => displayName)

describe("le rapport", () => {
  it(
    "l'en-tête, les comptes qui s'additionnent, les élèves pas encore faits par défaut ; aucun identifiant interne ni note",
    inRollback(async () => {
      const { client, pathOf, classroom, assignment, exercise, zoe } = await assignedClassroom()
      const model = await read(client, pathOf())
      expect(model).toEqual({
        classroomPublicId: classroom.public_id,
        classroomName: "3ème B",
        assignmentPublicId: assignment.public_id,
        exercisePublicId: exercise.public_id,
        exerciseTitle: "La méiose",
        materialShortname: "SVT",
        questionCount: 2,
        dueOn: "2026-10-08",
        assignedOn: "2026-10-02",
        isOverdue: true,
        canRemind: true,
        comprehension: {
          done: 3,
          present: 4,
          category: null,
          readable: false,
          badgeCounts: { none: 0, bronze: 1, silver: 0, gold: 1, diamond: 1 },
          trendCounts: { decline: 0 },
          weakestQuestion: null,
        },
        weakestQuestions: [],
        remediation: null,
        filter: "pending",
        pendingCount: 1,
        students: [{ publicId: zoe.public_id, displayName: "Zoé Pas-Encore", done: null }],
      })
    }),
  )

  it(
    "en retard le lendemain de l'échéance, jamais le jour même ni sans échéance",
    inRollback(async () => {
      const { client, pathOf, classroom, newExercise } = await assignedClassroom()
      clock("2026-10-08T20:00:00Z")
      expect((await read(client, pathOf())).isOverdue).toBe(false)
      clock("2026-10-09T08:00:00Z")
      expect((await read(client, pathOf())).isOverdue).toBe(true)
      const free = await assignTo(classroom, await newExercise("Sans date"))
      expect(await read(client, pathOf(free.public_id))).toMatchObject({ dueOn: null, isOverdue: false, questionCount: 0 })
    }),
  )

  it(
    "tous l'ont fait : « Faits » par défaut, plus de relance ; une remédiation seule compte comme faite",
    inRollback(async () => {
      const { client, pathOf, assignment, exercise, essential, zoe } = await assignedClassroom()
      const at = october(7)
      const knowledgeGap = await gap(zoe.id, essential.id)
      await session(zoe.id, exercise.id, {
        classroom_assignment_id: assignment.id,
        knowledge_gap_id: knowledgeGap.id,
        status: "completed",
        started_at: at,
        completed_at: at,
      })
      const model = await read(client, pathOf())
      expect(model).toMatchObject({ filter: "done", canRemind: false, pendingCount: 0, comprehension: { done: 4, present: 4 } })
      expect(model.students.find(({ displayName }) => displayName === "Zoé Pas-Encore")?.done?.doneOn).toBe("2026-10-07")
    }),
  )

  it(
    "personne dans la classe : des zéros, aucun élève parti nommé",
    inRollback(async () => {
      const { client, pathOf, teacher, newClassroom, newExercise, handIn } = await assignedClassroom()
      const classroom = await newClassroom()
      await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: classroom.id })
      const assignment = await assignTo(classroom, await newExercise("Vide", 1))
      const gone = await studentOf(classroom, "Gone", "Parti")
      await handIn(gone, october(9), 100, assignment)
      await leave(gone.id)
      const model = await read(client, pathOf(assignment.public_id, classroom.public_id))
      expect(model).toMatchObject({ comprehension: { done: 0, present: 0 }, students: [], canRemind: false, remediation: null })
    }),
  )

  it(
    "les questions, de la moins à la plus réussie, celles sans tentative à part, quel que soit le filtre ; l'énoncé sans balise",
    inRollback(async () => {
      const { client, quizPath, quizExercise } = await withQuiz(await assignedClassroom())
      await update("questions", quizExercise.questions[0]?.id ?? 0, {
        content: "<p>Calculer $\\lim_{x \\to 0} \\frac{\\sin x}{x}$ &lt; **deux**.</p>",
      })
      const { weakestQuestions, comprehension } = await read(client, `${quizPath}?filter=gold`)
      expect(weakestQuestions).toEqual([
        { number: 1, content: "Calculer $\\lim_{x \\to 0} \\frac{\\sin x}{x}$ < **deux**.", correct: 2, answered: 4 },
        { number: 2, content: "Question 2", correct: 2, answered: 2 },
      ])
      expect(comprehension.weakestQuestion).toBe(1)
    }),
  )

  it.each([
    ["Un <b>deux</b> &amp; trois", "Un deux & trois"],
    ["a < b", "a < b"],
    ["<p>q</p><script>x</script><form>f</form><!-- c -->", "q"],
    ["&amp;lt;", "&lt;"],
  ])("plainText(%j)", (html, text) => expect(plainText(html)).toBe(text))
})

describe("les élèves", () => {
  it(
    "chaque filtre a sa liste, par nom ; ce qui n'est pas un filtre est ignoré",
    inRollback(async () => {
      const { client, quizPath } = await withQuiz(await assignedClassroom())
      const standard = await read(client, quizPath)
      expect(standard).toMatchObject({
        filter: "pending",
        pendingCount: 4,
        comprehension: { done: 6, badgeCounts: { none: 0, bronze: 3, silver: 1, gold: 2, diamond: 0 } },
      })
      expect(names(standard)).toEqual(["Awa Bamba", "Jean Kouassi", "Zoé Pas-Encore", "Koffi Yao"])

      const done = await read(client, `${quizPath}?filter=done`)
      expect(names(done)).toEqual(["Marc Baisse", "Inès Difficile", "Omar Difficile", "Fanta Fragile", "Ali Progres", "Léa Stable"])
      expect(done.students[1]?.done).toEqual({ gradeOn20: 8, badge: "bronze", doneOn: "2026-10-03", packDeliveredAt: null })
      expect(names(await read(client, `${quizPath}?filter=gold`))).toEqual(["Marc Baisse", "Ali Progres"])

      for (const query of ["filter=platinum", "badge=bronze", "filter[]=gold", "filter[x]=1", "filter="])
        expect((await read(client, `${quizPath}?${query}`)).filter, query).toBe("pending")
    }),
  )

  it(
    "pas encore fait : une copie commencée aussi, jamais un élève parti ou anonymisé",
    inRollback(async () => {
      const { client, pathOf, classroom, newExercise, jean, handIn } = await assignedClassroom()
      const assignment = await assignTo(classroom, await newExercise("Autre", 1))
      await handIn(jean, october(10), 100, assignment)
      await session((await studentOf(classroom, "Sali", "Commencé")).id, assignment.assignable_id, {
        classroom_assignment_id: assignment.id,
      })
      for (const first of ["Paul", "Rita"]) await studentOf(classroom, first, "Attente")
      await leave((await studentOf(classroom, "Gone", "Parti")).id)
      await update("users", (await studentOf(classroom, "Anon", "Yme")).id, { anonymized_at: new Date() })
      expect(names(await read(client, pathOf(assignment.public_id)))).toEqual([
        "Paul Attente",
        "Rita Attente",
        "Awa Bamba",
        "Sali Commencé",
        "Zoé Pas-Encore",
        "Koffi Yao",
      ])
    }),
  )

  it(
    "le corrigé hors connexion reçu avant la copie se dit, et seulement alors",
    inRollback(async () => {
      const { client, pathOf, exercise, jean, koffi } = await assignedClassroom()
      const at = october(8, 9)
      for (const student of [jean, koffi])
        await create("offline_pack_deliveries", {
          student_id: student.id,
          exercise_id: exercise.id,
          first_delivered_at: at,
          last_delivered_at: at,
        })
      await db()
        .updateTable("exercise_sessions")
        .set({ started_at: october(7), completed_at: october(8, 8) })
        .where("student_id", "=", koffi.id)
        .execute()
      const { students } = await read(client, `${pathOf()}?filter=done`)
      expect(students.map(({ displayName, done }) => [displayName, done?.packDeliveredAt])).toEqual([
        ["Awa Bamba", null],
        ["Jean Kouassi", at.toISOString()],
        ["Koffi Yao", null],
      ])
    }),
  )
})

describe("la remédiation à faire en classe", () => {
  it(
    "un autre exercice de la fiche, pourquoi, l'erreur fréquente, puis chaque question corrigée",
    inRollback(async () => {
      const { client, quizPath, remedial } = await withRemediation()
      await kindQuestion(remedial.id, "fill_blank", [{ content: "douze", blank: 1 }], { content: "Il y a ___ mois." })
      const { remediation } = await read(client, quizPath)
      expect(remediation).toMatchObject({
        exerciseTitle: "S'entraîner aux formes 0/0",
        targets: [1],
        essentialName: "Lever une forme indéterminée",
        gapCount: 2,
        present: 10,
        pitfall: "Conclure « 0/0 = 0 ».",
      })
      expect(remediation?.questions).toHaveLength(3)
      expect(remediation?.questions[0]).toMatchObject({
        kindName: "choice",
        content: "Calculez la limite de (x² − 9)/(x − 3) quand x → 3.",
        explanation: "Forme 0/0 : on factorise x² − 9.",
      })
      expect(remediation?.questions[0]?.answers.filter(({ correct }) => correct)).toEqual([
        { content: "6", correct: true, matchContent: null },
      ])
      expect(remediation?.questions[2]?.content).toBe("Il y a …………… mois.")
      expect(JSON.stringify(remediation)).not.toContain('"id"')
    }),
  )

  it(
    "l'équipe la lit aussi, sans relance ni fait d'usage",
    inRollback(async () => {
      const { quizPath } = await withRemediation()
      const model = await read(await signInAs("team"), quizPath)
      expect(model.remediation?.questions).toHaveLength(2)
      expect(model.canRemind).toBe(false)
      expect(await events("followup_viewed")).toEqual([])
    }),
  )

  it(
    "absente : pas d'autre exercice, aucune lacune, exercice introuvable, ou correction refusée — la page reste lue",
    inRollback(async () => {
      const { client, quizPath, remedial, pathOf } = await withRemediation()
      const absent = async (path: string = quizPath) => {
        const model = await read(client, path)
        expect(model.remediation).toBeNull()
        expect(JSON.stringify(model)).not.toMatch(/on factorise|Quantité conjuguée|S'entraîner aux formes/)
      }
      await absent(pathOf())
      const refused = vi.spyOn(RevealAnswersPolicy.prototype, "call").mockReturnValue(failure("forbidden"))
      await absent()
      refused.mockRestore()
      const missing = vi.spyOn(ExerciseRepository.prototype, "findByPublicId").mockResolvedValue(null)
      await absent()
      missing.mockRestore()
      expect((await read(client, quizPath)).remediation).not.toBeNull()
      await update("exercises", remedial.id, { status: "draft" })
      await absent()
      await update("exercises", remedial.id, { status: "published" })
      await db().deleteFrom("knowledge_gaps").execute()
      await absent()
    }),
  )
})

describe("droits", () => {
  it(
    "élève, autre enseignant, direction : 403 sans aucun nom, filtre ou non ; rien n'est écrit",
    inRollback(async () => {
      const { school, quizPath, pathOf, zoe } = await withRemediation()
      const rights = { visitor: 401, student: 403, school_admin: 403, teacher: 403, team: 200 }
      await expectRights(`GET ${pathOf()}`, rights, { options: { schoolId: school.id } })
      const inside = await clientFor(zoe)
      for (const client of [
        inside,
        await signInAs("teacher", {}, { schoolId: school.id }),
        await signInAs("school_admin", {}, { schoolId: school.id }),
      ])
        for (const path of [quizPath, `${quizPath}?filter=bronze`]) {
          const { status, text } = await client.get(path)
          expect(status).toBe(403)
          expect(text).toBe('{"error":"forbidden"}')
        }
      expect(await events("followup_viewed")).toEqual([])
    }),
  )

  it(
    "la matière du devoir, dans cet établissement, avant toute lecture du rapport",
    inRollback(async () => {
      const { school, classroom, material, pathOf } = await assignedClassroom()
      const call = vi.spyOn(AssignmentFollowUpQuery.prototype, "call")
      const bare = await teacherOf({ school, classrooms: [classroom] })
      const elsewhere = await create("schools")
      await create("teacher_schools", { teacher_id: bare.id, school_id: elsewhere.id, primary: false })
      await create("teacher_school_materials", { teacher_id: bare.id, school_id: elsewhere.id, material_id: material.id })
      const other = await teacherOf({ school, classrooms: [classroom], materials: [await create("materials")] })
      for (const user of [bare, other]) expect((await (await clientFor(user)).get(pathOf())).text).toBe('{"error":"forbidden"}')
      expect(call).not.toHaveBeenCalled()
    }),
  )

  it(
    "404 : devoir inconnu, retiré, d'une autre classe, disparu entre deux lectures ; classe archivée",
    inRollback(async () => {
      const { client, pathOf, classroom, teacher, newClassroom, newExercise, assignment } = await assignedClassroom()
      const withdrawn = await assignTo(classroom, await newExercise("Retiré"), {
        status: "archived",
        archived_by_id: teacher.id,
        archived_at: new Date(),
      })
      const [elsewhere, closed] = [await newClassroom(), await newClassroom({ status: "archived" })]
      for (const { id } of [elsewhere, closed]) await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: id })
      const inClosed = await assignTo(closed, await newExercise("Fermé"))
      const team = await signInAs("team")
      for (const path of [
        pathOf("inconnu"),
        pathOf(withdrawn.public_id),
        pathOf(assignment.public_id, elsewhere.public_id),
        pathOf(assignment.public_id, "inconnue"),
        pathOf(inClosed.public_id, closed.public_id),
        `${pathOf(inClosed.public_id, closed.public_id)}?filter=bronze`,
      ])
        for (const reader of [client, team]) expect((await reader.get(path)).status, path).toBe(404)

      vi.spyOn(AssignmentFollowUpQuery.prototype, "call").mockResolvedValue(null)
      const comprehension = vi.spyOn(ComprehensionDetailQuery.prototype, "call")
      expect((await client.get(pathOf())).status).toBe(404)
      expect(comprehension).not.toHaveBeenCalled()
      expect(await events("followup_viewed")).toEqual([])
    }),
  )

  it(
    "la consultation s'écrit une fois par devoir et par jour, l'identifiant public haché",
    inRollback(async () => {
      const { client, pathOf, teacher, school, classroom, assignment } = await assignedClassroom()
      await read(client, pathOf())
      await read(client, `${pathOf()}?filter=done`)
      const [event, ...others] = await events("followup_viewed")
      expect(others).toEqual([])
      expect(event).toMatchObject({ user_id: teacher.id, role: "teacher", school_id: school.id, classroom_id: classroom.id })
      expect(event?.properties).toEqual({ object: "assignment", assignment_id: assignment.id })
      const digest = createHash("sha256").update(`${teacher.id}:assignment:${assignment.public_id}:2026-10-12`).digest("hex")
      expect(event?.dedup_key).toBe(`view:${digest}`)
    }),
  )
})

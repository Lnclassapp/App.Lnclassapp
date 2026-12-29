import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import type { NewAssignmentModel } from "#contracts/classroom/assignments.ts"
import routes from "#server/api/classroom/assignments.routes.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { teacherOf } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { assigned, assignTo, clock, daysOf, knowDays, teaching } from "./assigning-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
beforeEach(() => clock())
afterEach(() => {
  setQueue(null)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function setup() {
  const given = await teaching()
  const exercise = await given.newExercise("Méiose")
  const client = await clientFor(given.teacher)
  const path = `/api/classrooms/${given.classroom.public_id}/assignments`
  const bodyOf = (key: string, more: object = {}) => ({ assignable_type: "Exercise", assignable_key: key, ...more })
  const assign = (more: object = {}, as: Client = client) => as.post(path, bodyOf(exercise.public_id, more))
  const archive = (publicId: string, classroomPublicId = given.classroom.public_id, as: Client = client) =>
    as.patch(`/api/assignments/${publicId}/archive`, { classroom_public_id: classroomPublicId })
  return { ...given, exercise, client, path, bodyOf, assign, archive }
}
const notice = (message: string) => ({ flash: { kind: "notice", message } })
const refused = (message: string) => ({ status: 422, json: { flash: { kind: "alert", message, title: "Action refusée" } } })
const OTHER_LEVEL = "Ce contenu n'est pas du niveau de la classe : ses élèves ne pourraient pas l'ouvrir."

describe("assigner", () => {
  it(
    "assigné pour la prochaine séance, puis retiré, puis assigné de nouveau : une nouvelle ligne",
    inRollback(async () => {
      const { teacher, classroom, exercise, assign, archive } = await setup()
      await knowDays(teacher, classroom)
      const jobs: string[] = []
      setQueue({ enqueue: async (name) => jobs.push(name) > 0 })

      expect(await assign()).toMatchObject({ status: 200, json: notice("Méiose ajouté à 6ème 1, à rendre jeudi 8 oct.") })
      const [row] = await assigned()
      expect(row).toMatchObject({ status: "active", assignable_id: exercise.id, assigned_by_id: teacher.id, due_on: "2026-10-08" })

      expect(await archive(row?.public_id ?? "")).toMatchObject({ status: 200, json: notice("Méiose retiré de 6ème 1.") })
      expect((await assigned())[0]).toMatchObject({ status: "archived", archived_by_id: teacher.id })
      expect((await assign()).status).toBe(200)
      expect((await assigned()).map(({ status }) => status)).toEqual(["archived", "active"])
      expect(await daysOf(teacher)).toEqual([1, 4])
    }),
  )

  it(
    "les jours cochés dans la fenêtre sont gardés ; une demande forgée « plus tard » ne change rien",
    inRollback(async () => {
      const { teacher, assign } = await setup()
      expect((await assign({ weekdays: ["", "1", "4"], later: "1" })).json).toEqual(notice("Méiose ajouté à 6ème 1, à rendre jeudi 8 oct."))
      expect(await daysOf(teacher)).toEqual([1, 4])
    }),
  )

  it(
    "un mois écrit en entier garde son seul point",
    inRollback(async () => {
      clock("2027-05-03T10:00:00Z")
      const { assign } = await setup()
      expect((await assign({ weekdays: ["1", "4"] })).json).toEqual(notice("Méiose ajouté à 6ème 1, à rendre jeudi 6 mai."))
    }),
  )

  it(
    "sans aucun jour, coché ou connu : 422 sous le champ, rien d'écrit ; exercice ou classe inconnus : 404",
    inRollback(async () => {
      const { teacher, client, path, bodyOf, assign } = await setup()
      for (const more of [{}, { weekdays: [""] }, { weekdays: [] }, { weekdays: ["7"] }, { later: "1" }])
        expect(await assign(more)).toMatchObject({ status: 422, json: { errors: { weekdays: ["Cochez au moins un jour."] } } })
      expect((await client.post(path, bodyOf("inconnu", { weekdays: [""] }))).status).toBe(404)
      expect((await client.post("/api/classrooms/inconnue/assignments", bodyOf("inconnu"))).status).toBe(404)
      expect(await assigned()).toEqual([])
      expect(await daysOf(teacher)).toEqual([])
    }),
  )

  it(
    "refus en place : déjà assigné, déjà retiré, autre type, autre niveau",
    inRollback(async () => {
      const { teacher, classroom, client, path, bodyOf, assign, archive, exercise } = await setup()
      await knowDays(teacher, classroom)
      const row = await assignTo(classroom, exercise)
      expect(await assign()).toMatchObject(refused("Déjà assigné à cette classe"))

      expect((await archive(row.public_id)).status).toBe(200)
      expect(await archive(row.public_id)).toMatchObject(refused("Déjà retiré de cette classe"))

      for (const assignable_type of ["Course", "Essential", "User", ""])
        expect(await client.post(path, bodyOf(exercise.public_id, { assignable_type }))).toMatchObject(
          refused("Ce type de contenu ne s'assigne pas à une classe."),
        )
      const elsewhere = await teaching("Tle D", "Maths")
      expect(await client.post(path, bodyOf((await elsewhere.newExercise("Limites")).public_id))).toMatchObject(refused(OTHER_LEVEL))
      expect(await assigned()).toHaveLength(1)
    }),
  )

  it(
    "course perdue à l'écriture : refus, et les jours cochés juste avant sont annulés",
    inRollback(async () => {
      const { teacher, classroom, exercise, assign } = await setup()
      const row = await assignTo(classroom, exercise)
      // La ligne active apparaît après la lecture : seul l'index unique de PostgreSQL la voit.
      const read = vi.spyOn(AssignmentRepository.prototype, "activeFor").mockResolvedValue(null)
      expect(await assign({ weekdays: ["1", "4"] })).toMatchObject(refused("Déjà assigné à cette classe"))
      expect(read).toHaveBeenCalledOnce()
      expect(await daysOf(teacher)).toEqual([])
      expect((await assigned()).map(({ id }) => id)).toEqual([row.id])
    }),
  )

  it(
    "un exercice de même niveau mais d'une autre série : refusé",
    inRollback(async () => {
      const { teacher, level, newClassroom, essential, course, client, bodyOf, exercise } = await setup()
      const [c, d] = [await create("series"), await create("series")]
      await db().updateTable("courses").set({ series_id: d.id }).where("id", "=", course.id).execute()
      const classroom = await newClassroom({ level_id: level.id, series_id: c.id })
      await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: classroom.id })
      await knowDays(teacher, classroom)
      expect(essential.course_id).toBe(course.id)
      expect(await client.post(`/api/classrooms/${classroom.public_id}/assignments`, bodyOf(exercise.public_id))).toMatchObject(
        refused(OTHER_LEVEL),
      )
    }),
  )

  it(
    "exercice en brouillon ou inconnu : 404 ; corps mal formé : 400",
    inRollback(async () => {
      const { teacher, classroom, client, path, bodyOf, newExercise } = await setup()
      await knowDays(teacher, classroom)
      const draft = await newExercise("Brouillon")
      await db().updateTable("exercises").set({ status: "draft" }).where("id", "=", draft.id).execute()
      for (const key of [draft.public_id, "inconnu"]) expect((await client.post(path, bodyOf(key))).status).toBe(404)
      for (const body of [{}, { weekdays: "1" }, "[", { assignable_key: { a: 1 } }])
        expect((await client.post(path, body)).status, JSON.stringify(body)).toBe(400)
      expect(await assigned()).toEqual([])
    }),
  )

  it(
    "deux enseignants : l'échéance suit les jours de l'auteur",
    inRollback(async () => {
      const { school, teacher, classroom, client, path, bodyOf, newExercise } = await setup()
      const colleague = await teacherOf({ school, classrooms: [classroom] })
      await knowDays(teacher, classroom, [2])
      await knowDays(colleague, classroom, [5])
      await client.post(path, bodyOf((await newExercise("A")).public_id))
      await (await clientFor(colleague)).post(path, bodyOf((await newExercise("B")).public_id))
      expect((await assigned()).map(({ due_on }) => due_on)).toEqual(["2026-10-06", "2026-10-09"])
    }),
  )
})

describe("droits", () => {
  it(
    "autre classe, élève, direction, visiteur, classe archivée : rien n'est écrit ; une assignation d'une autre classe : 404",
    inRollback(async () => {
      const { school, teacher, classroom, exercise, path, bodyOf, archive, newClassroom, client } = await setup()
      const row = await assignTo(classroom, exercise)
      const body = bodyOf(exercise.public_id, { weekdays: ["1"] })
      const others = { visitor: 401, student: 403, school_admin: 403, teacher: 403 }
      await expectRights(`POST ${path as `/${string}`}`, others, { body, options: { schoolId: school.id } })
      await expectRights(`PATCH /api/assignments/${row.public_id}/archive`, others, {
        body: { classroom_public_id: classroom.public_id },
        options: { schoolId: school.id },
      })

      const second = await newClassroom()
      await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: second.id })
      expect((await archive(row.public_id, second.public_id)).status).toBe(404)
      expect((await client.patch(`/api/assignments/${row.public_id}/archive`)).status).toBe(404)

      const closed = await newClassroom({ status: "archived" })
      await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: closed.id })
      expect((await client.post(`/api/classrooms/${closed.public_id}/assignments`, body)).status).toBe(403)
      expect((await assigned()).map(({ id, status }) => [id, status])).toEqual([[row.id, "active"]])
      expect(await daysOf(teacher)).toEqual([])
    }),
  )

  it(
    "l'enseignant de la classe, passé dans un autre établissement, est refusé avec quoi faire",
    inRollback(async () => {
      const { path, bodyOf, exercise, classroom } = await setup()
      const moved = await teacherOf({ school: await create("schools"), classrooms: [classroom] })
      const reply = await (await clientFor(moved)).post(path, bodyOf(exercise.public_id))
      expect(reply).toMatchObject({ status: 403, json: { error: "forbidden", flash: { kind: "alert" } } })
      expect(await assigned()).toEqual([])
    }),
  )

  it(
    "l'équipe assigne sans échéance, même depuis une carte ; des jours envoyés par elle : 403",
    inRollback(async () => {
      const { assign } = await setup()
      const team = await signInAs("team")
      expect((await assign({ weekdays: ["1"] }, team)).status).toBe(403)
      expect(await assigned()).toEqual([])
      expect((await assign({ card: "1" }, team)).json).toEqual(notice("Méiose ajouté à 6ème 1."))
      expect((await assigned())[0]?.due_on).toBeNull()
    }),
  )
})

describe("depuis la carte de l'exercice", () => {
  it(
    "la notification porte « Annuler », qui retire l'assignation ; un second geste est refusé",
    inRollback(async () => {
      const { teacher, classroom, client, assign } = await setup()
      await knowDays(teacher, classroom)
      const reply = await assign({ card: "1" })
      const [row] = await assigned()
      const href = `/assignments/${row?.public_id}/archive?batch_sheet=1&classroom_public_id=${classroom.public_id}`
      expect(reply.json).toEqual({
        flash: { kind: "notice", message: "Assigné à la 6ème 1 · pour jeu. 8 oct.", action: { label: "Annuler", method: "patch", href } },
      })
      expect(await assign({ card: "1" })).toMatchObject(refused("Déjà assigné à cette classe"))

      expect((await client.patch(`/api${href}`)).json).toEqual(notice("Méiose retiré de 6ème 1."))
      expect((await assigned())[0]?.status).toBe("archived")
      expect(await client.patch(`/api${href}`)).toMatchObject(refused("Déjà retiré de cette classe"))
    }),
  )

  it.each([5, 6, 7, 8, 9, 10, 11])("le %i octobre : la date annoncée est celle qui est écrite", (day) =>
    inRollback(async () => {
      clock(`2026-10-${String(day).padStart(2, "0")}T10:00:00Z`)
      const { teacher, classroom, assign } = await setup()
      await knowDays(teacher, classroom)
      const due = day >= 5 && day < 8 ? ["2026-10-08", "jeu. 8 oct."] : ["2026-10-12", "lun. 12 oct."]
      expect((await assign({ card: "1" })).json).toMatchObject({ flash: { message: `Assigné à la 6ème 1 · pour ${due[1]}` } })
      expect((await assigned())[0]?.due_on).toBe(due[0])
    })(),
  )
})

describe("la fenêtre des jours", () => {
  it(
    "nomme la classe et l'exercice, avec la date du serveur ; aucun identifiant interne",
    inRollback(async () => {
      const { classroom, exercise, client, path } = await setup()
      const { status, json } = await client.get<NewAssignmentModel>(`${path}/new?assignable_key=${exercise.public_id}&compact=1&card=1`)
      expect(status).toBe(200)
      expect(json).toEqual({
        classroomPublicId: classroom.public_id,
        classroomName: "6ème 1",
        exercisePublicId: exercise.public_id,
        today: "2026-10-05",
      })
    }),
  )

  it(
    "404 : exercice inconnu, absent ou en brouillon, classe inconnue ou archivée ; 403 : l'équipe et un autre enseignant",
    inRollback(async () => {
      const { school, teacher, classroom, exercise, client, path, newClassroom, newExercise } = await setup()
      const draft = await newExercise("Brouillon")
      await db().updateTable("exercises").set({ status: "draft" }).where("id", "=", draft.id).execute()
      const closed = await newClassroom({ status: "archived" })
      await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: closed.id })
      const query = `?assignable_key=${exercise.public_id}`
      for (const wrong of [
        `${path}/new?assignable_key=inconnu`,
        `${path}/new`,
        `${path}/new?assignable_key=${draft.public_id}`,
        `/api/classrooms/${closed.public_id}/assignments/new${query}`,
        `/api/classrooms/inconnue/assignments/new${query}`,
      ])
        expect((await client.get(wrong)).status, wrong).toBe(404)
      await expectRights(
        `GET /api/classrooms/${classroom.public_id}/assignments/new${query}`,
        { visitor: 401, student: 403, school_admin: 403, teacher: 403, team: 403 },
        { options: { schoolId: school.id } },
      )
    }),
  )
})

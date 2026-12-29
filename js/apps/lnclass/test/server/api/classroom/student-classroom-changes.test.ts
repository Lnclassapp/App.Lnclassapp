import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { AssignmentFollowUpModel } from "#contracts/classroom/assignment-follow-ups.ts"
import type { ClassroomModel } from "#contracts/classroom/classrooms.ts"
import type { StudentArchiveModel } from "#contracts/classroom/student-archives.ts"
import type { ConfirmClassroomChangeModel, StudentClassroomChangeModel } from "#contracts/classroom/student-classroom-changes.ts"
import type { DepartedStudentsModel } from "#contracts/school-admin/departed-students.ts"
import assignmentFollowUps from "#server/api/classroom/assignment-follow-ups.routes.ts"
import { CLASS_LINK_RATE_LIMIT } from "#server/api/classroom/class-picker.ts"
import classrooms from "#server/api/classroom/classrooms.routes.ts"
import studentArchives from "#server/api/classroom/student-archives.routes.ts"
import studentClassroomChanges from "#server/api/classroom/student-classroom-changes.routes.ts"
import studentClassroomChoices from "#server/api/classroom/student-classroom-choices.routes.ts"
import departedStudents from "#server/api/school-admin/departed-students.routes.ts"
import { captureLogs } from "#server/http/log.ts"
import { isWithin } from "#server/http/rate-limit.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { attempt, done, recordMedal } from "../../../assessment/queries/support.ts"
import { exerciseWith } from "../../../assessment/repositories/support.ts"
import { teacherOf } from "../../../classroom/queries/reads-support.ts"
import { clientFor, expectRights, testApp, type UserRow, withDatabase } from "../../../support/index.ts"
import { direction } from "../school-admin/support.ts"
import { assignTo } from "./assigning-support.ts"

withDatabase()
testApp([studentClassroomChanges, studentClassroomChoices, assignmentFollowUps, classrooms, studentArchives, departedStudents])
afterEach(() => {
  vi.restoreAllMocks()
  captureLogs(null)
})

const CHANGE = "/api/students/classroom/change"
const CONFIRM = `${CHANGE}/confirm`
const DEAD_LINK = "cccccccccccc"
const TO_CHANGE = { redirect: "/students/classroom/change" }
const TO_CHOICE = { redirect: "/students/classroom/new" }
const SAME = "Tu es déjà dans cette classe."
const FULL = "Cette classe est complète."
const RATE_LIMITED = "Trop de tentatives en une minute. Patientez un instant, puis réessayez."
const UNAVAILABLE = { classroom_public_id: ["Cette classe n'est pas disponible. Choisis-en une dans la liste."] }
type Page = StudentClassroomChangeModel
type Fields = Record<string, string>

/** Awa est en 2nde A à Cocody, avec 2nde B ; 2nde C est au Collège Saint-Viateur. */
async function setup() {
  const drena = await create("drenas", { name: "Abidjan 1" })
  const cocody = await create("schools", { drena_id: drena.id, name: "Lycée Moderne de Cocody" })
  const viateur = await create("schools", { drena_id: drena.id, name: "Collège Saint-Viateur" })
  const level = await create("levels", { name: "2nde" })
  const classroom = (school: { id: number }, name: string) => create("classrooms", { school_id: school.id, level_id: level.id, name })
  const [a, b, c] = [await classroom(cocody, "2nde A"), await classroom(cocody, "2nde B"), await classroom(viateur, "2nde C")]
  const student = await create("users", { role: "student", first_name: "Awa" })
  await join(student, a.id)
  const cascade = (chosen = c, school = chosen === c ? viateur : cocody): Fields => ({
    drena_public_id: drena.public_id,
    school_public_id: school.public_id,
    level_slug: level.slug,
    classroom_public_id: chosen.public_id,
  })
  return { cocody, viateur, level, a, b, c, student, cascade, client: await clientFor(student) }
}
const join = (student: Pick<UserRow, "id">, classroom_id: number, attributes = {}) =>
  create("classroom_students", { classroom_id, student_id: student.id, primary: true, joined_via: "standard", ...attributes })
const removed = async () => ({ left_at: new Date(), removed_at: new Date(), removed_by_id: (await create("users")).id })
const archive = (id: number) =>
  db().updateTable("classrooms").set({ status: "archived", archived_at: new Date() }).where("id", "=", id).execute()
const limitTo = (id: number, max_students: number) => db().updateTable("classrooms").set({ max_students }).where("id", "=", id).execute()
const memberships = (student: Pick<UserRow, "id">) =>
  db().selectFrom("classroom_students").selectAll().where("student_id", "=", student.id).orderBy("id").execute()
const open = async (student: Pick<UserRow, "id">) =>
  (await memberships(student)).filter((row) => row.left_at === null).map((row) => [row.classroom_id, row.joined_via])
const moves = () => db().selectFrom("audit_events").selectAll().where("action", "=", "classroom.student_moved").execute()
const scoped = (fields: Fields) =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [`student_classroom_change[${key}]`, value]))
const confirm = (fields: Fields) => `${CONFIRM}?${new URLSearchParams("link_token" in fields ? fields : scoped(fields))}`

describe("« Changer de classe »", () => {
  it(
    "la classe actuelle, son établissement coché et ses niveaux",
    inRollback(async () => {
      const { client, a, cocody, level } = await setup()
      const { status, json } = await client.get(CHANGE)
      expect(status).toBe(200)
      expect(json).toEqual({
        linkInvalid: false,
        current: { publicId: a.public_id, name: "2nde A", schoolName: "Lycée Moderne de Cocody" },
        picker: {
          search: {
            chosen: { publicId: cocody.public_id, name: "Lycée Moderne de Cocody", drenaName: "Abidjan 1" },
            result: null,
            term: null,
          },
          levels: [{ slug: level.slug, name: "2nde" }],
          levelSlug: null,
          classrooms: null,
          classroomPublicId: null,
        },
      })
    }),
  )

  it(
    "les choix envoyés en GET (sans JavaScript) listent les classes du niveau",
    inRollback(async () => {
      const { client, a, b, cascade } = await setup()
      const { classroom_public_id: _, ...fields } = cascade(a)
      const { json } = await client.get<Page>(`${CHANGE}?${new URLSearchParams(scoped(fields))}`)
      expect(json.picker.classrooms?.map(({ publicId }) => publicId)).toEqual([a.public_id, b.public_id])
    }),
  )
})

describe("la confirmation", () => {
  it(
    "ce que l'élève quitte et rejoint, un autre établissement, les champs à renvoyer ; rien n'est écrit",
    inRollback(async () => {
      const { client, a, b, student, cascade } = await setup()
      const { status, json } = await client.get(confirm(cascade()))
      expect(status).toBe(200)
      expect(json).toEqual({
        current: { name: "2nde A", levelName: "2nde", schoolName: "Lycée Moderne de Cocody" },
        destination: { name: "2nde C", levelName: "2nde", schoolName: "Collège Saint-Viateur" },
        otherSchool: true,
        viaLink: false,
        fields: cascade(),
      })
      const same = (await client.get<ConfirmClassroomChangeModel>(confirm(cascade(b)))).json
      expect([same.destination.name, same.otherSchool]).toEqual(["2nde B", false])
      expect([await open(student), await moves()]).toEqual([[[a.id, "standard"]], []])
    }),
  )

  it(
    "par un lien : la classe du lien, et son seul jeton à renvoyer",
    inRollback(async () => {
      const { client, c } = await setup()
      const { json } = await client.get<ConfirmClassroomChangeModel>(confirm({ link_token: c.link_token.toUpperCase() }))
      expect([json.destination.name, json.viaLink, json.fields]).toEqual(["2nde C", true, { link_token: c.link_token }])
    }),
  )

  it(
    "relit la classe : hors de la cascade, la même, aucune (422), complète (403), lien mort (retour, dit une fois)",
    inRollback(async () => {
      const { client, a, c, cocody, cascade } = await setup()
      const refusals: [Fields, number, object][] = [
        [cascade(c, cocody), 422, UNAVAILABLE],
        [cascade(a), 422, { base: [SAME] }],
        [{ ...cascade(), classroom_public_id: "" }, 422, { classroom_public_id: ["Choisis ta classe."] }],
      ]
      for (const [fields, expected, errors] of refusals) {
        const { status, json } = await client.get<Page>(confirm(fields))
        expect([status, json.errors, json.current.name]).toEqual([expected, errors, "2nde A"])
      }
      await limitTo(c.id, 1)
      await join(await create("users"), c.id)
      const full = await client.get<Page>(confirm(cascade()))
      expect([full.status, full.json.errors]).toEqual([403, { base: [FULL] }])

      for (const link_token of [DEAD_LINK, "mal formé"]) {
        expect((await client.get(confirm({ link_token }))).json).toEqual(TO_CHANGE)
        expect((await client.get<Page>(CHANGE)).json.linkInvalid).toBe(true)
        expect((await client.get<Page>(CHANGE)).json.linkInvalid).toBe(false)
      }
    }),
  )

  it(
    "le lien d'une classe archivée dit son motif, en 403",
    inRollback(async () => {
      const { client, c } = await setup()
      await archive(c.id)
      const { status, json } = await client.get<Page>(confirm({ link_token: c.link_token }))
      expect([status, json.linkInvalid]).toEqual([403, false])
      expect(json.errors?.base).toEqual(["Cette classe est archivée. Choisis ta classe."])
    }),
  )

  it(
    "60 liens par minute, au compteur commun du lien de classe ; le 61e reçoit 429 sans rien de la classe visée",
    inRollback(async () => {
      const { client, c, cascade } = await setup()
      const headers = { "X-Forwarded-For": "203.0.113.8" }
      for (let i = 0; i < 59; i++) await isWithin(CLASS_LINK_RATE_LIMIT, headers["X-Forwarded-For"])
      expect((await client.get(confirm({ link_token: DEAD_LINK }), { headers })).json).toEqual(TO_CHANGE)
      const { status, json, text } = await client.get<Page>(confirm({ link_token: c.link_token }), { headers })
      expect([status, json.errors]).toEqual([429, { base: [RATE_LIMITED] }])
      expect(text).not.toMatch(new RegExp(`${c.public_id}|${c.link_token}|2nde C`))
      expect((await client.get(confirm(cascade()), { headers })).status, "la cascade n'est pas comptée").toBe(200)
    }),
  )
})

describe("l'envoi", () => {
  it(
    "quitte l'ancienne classe sans retrait, entre dans la nouvelle, laisse une trace avec l'adresse de la demande",
    inRollback(async () => {
      const { client, a, c, viateur, student, cascade } = await setup()
      const { json } = await client.post(CHANGE, cascade(), { headers: { "X-Forwarded-For": "203.0.113.9" } })
      expect(json).toEqual({ redirect: "/students", flash: { kind: "notice", message: "Bienvenue en 2nde C !" } })
      expect(await open(student)).toEqual([[c.id, "standard"]])
      const left = (await memberships(student)).filter((row) => row.left_at)
      expect(left.map((row) => [row.classroom_id, row.removed_at])).toEqual([[a.id, null]])
      expect(await moves()).toMatchObject([
        {
          actor_id: student.id,
          subject_type: "User",
          subject_id: student.id,
          ip_address: "203.0.113.9",
          metadata: { from_classroom_id: a.id, to_classroom_id: c.id, to_school_id: viateur.id, via: "standard" },
        },
      ])
    }),
  )

  it(
    "la classe dont l'élève a été retiré : 403 par la cascade ; son lien efface le retrait, sur la même ligne",
    inRollback(async () => {
      const { client, c, viateur, student, cascade } = await setup()
      await join(student, c.id, await removed())
      const { status, json } = await client.post<Page>(CHANGE, cascade())
      expect([status, json.errors?.base]).toEqual([403, ["Tu ne peux pas rejoindre cette classe. Demande son lien à ton enseignant."]])
      expect(json.picker.search.chosen?.publicId).toBe(viateur.public_id)

      expect((await client.post(CHANGE, { link_token: c.link_token })).json).toMatchObject({ redirect: "/students" })
      expect(await open(student)).toEqual([[c.id, "link"]])
      const rows = (await memberships(student)).filter((row) => row.classroom_id === c.id)
      expect(rows.map((row) => [row.joined_via, row.left_at, row.removed_at, row.removed_by_id])).toEqual([["link", null, null, null]])
    }),
  )

  it(
    "les refus rendent « Changer de classe » : la même et hors de la cascade (422), lien mort, complète (403, la classe du lien)",
    inRollback(async () => {
      const { client, a, c, cocody, level, student, cascade } = await setup()
      const same = await client.post<Page>(CHANGE, cascade(a))
      expect([same.status, same.json.errors]).toEqual([422, { base: [SAME] }])
      const outside = await client.post<Page>(CHANGE, cascade(c, cocody))
      expect([outside.status, outside.json.errors]).toEqual([422, UNAVAILABLE])
      expect((await client.post(CHANGE, { link_token: DEAD_LINK })).json).toEqual(TO_CHANGE)
      expect((await client.get<Page>(CHANGE)).json.linkInvalid).toBe(true)

      await limitTo(c.id, 1)
      await join(await create("users"), c.id)
      const full = await client.post<Page>(CHANGE, { link_token: c.link_token })
      expect([full.status, full.json.errors]).toEqual([403, { base: [FULL] }])
      const { search, levelSlug, classrooms } = full.json.picker
      expect([search.chosen?.name, levelSlug, classrooms?.[0]?.full]).toEqual(["Collège Saint-Viateur", level.slug, true])
      expect([await open(student), await moves()]).toEqual([[[a.id, "standard"]], []])
    }),
  )

  it(
    "sa propre classe complète : « déjà dans cette classe », jamais « complète », à la confirmation comme à l'envoi",
    inRollback(async () => {
      const { client, a } = await setup()
      await limitTo(a.id, 1)
      const fields = { link_token: a.link_token }
      for (const { status, json } of [await client.get<Page>(confirm(fields)), await client.post<Page>(CHANGE, fields)])
        expect([status, json.errors]).toEqual([422, { base: [SAME] }])
    }),
  )

  it(
    "une classe archivée entre la confirmation et l'envoi : 403 et le motif par le lien, 422 par la cascade",
    inRollback(async () => {
      const { client, a, c, student, cascade } = await setup()
      await archive(c.id)
      const byLink = await client.post<Page>(CHANGE, { link_token: c.link_token })
      expect([byLink.status, byLink.json.errors?.base?.[0]]).toEqual([403, "Cette classe est archivée. Choisis ta classe."])
      // La classe du lien n'est plus montrée : la cascade revient sur la classe actuelle.
      expect(byLink.json.picker.search.chosen?.name).toBe("Lycée Moderne de Cocody")
      const byCascade = await client.post<Page>(CHANGE, cascade())
      expect([byCascade.status, byCascade.json.errors]).toEqual([422, UNAVAILABLE])
      expect([await open(student), await moves()]).toEqual([[[a.id, "standard"]], []])
    }),
  )

  it(
    "deux envois identiques : un seul changement ; le retour rouvre la même ligne",
    inRollback(async () => {
      const { client, a, c, student, cascade } = await setup()
      await client.post(CHANGE, cascade())
      const again = await client.post<Page>(CHANGE, cascade())
      expect([again.status, again.json.errors]).toEqual([422, { base: [SAME] }])
      expect([await open(student), (await moves()).length]).toEqual([[[c.id, "standard"]], 1])

      await client.post(CHANGE, cascade(a))
      expect((await memberships(student)).filter((row) => row.classroom_id === a.id).map((row) => row.left_at)).toEqual([null])
      expect([await open(student), (await moves()).length]).toEqual([[[a.id, "standard"]], 2])
    }),
  )

  it(
    "le sixième envoi d'une minute reçoit 429, rien de plus n'est écrit",
    inRollback(async () => {
      const { client, a, student, cascade } = await setup()
      for (let i = 0; i < 5; i++) expect((await client.post(CHANGE, cascade(a))).status).toBe(422)
      const { status, json } = await client.post<Page>(CHANGE, cascade())
      expect([status, json.errors]).toEqual([429, { base: [RATE_LIMITED] }])
      expect(await open(student)).toEqual([[a.id, "standard"]])
    }),
  )

  it(
    "une course entre deux classes : « Réessaie » en 409, l'ancienne gardée, une ligne de journal sans contact ni jeton",
    inRollback(async () => {
      const { client, a, c, student, cascade } = await setup()
      const lines: string[] = []
      captureLogs((line) => lines.push(line))
      vi.spyOn(MembershipRepository.prototype, "addPrimary").mockResolvedValue(failure("conflict", { base: ["already_member"] }))
      for (const body of [cascade(), { link_token: c.link_token }]) {
        const { status, json } = await client.post<Page>(CHANGE, body)
        expect([status, json.errors]).toEqual([409, { base: ["Ton changement n'a pas pu se faire. Réessaie."] }])
      }
      expect([await open(student), await moves()]).toEqual([[[a.id, "standard"]], []])
      const conflicts = lines.map((line) => JSON.parse(line)).filter(({ event }) => event === "classroom.change_conflict")
      expect(conflicts).toMatchObject(Array(2).fill({ user_id: student.id, to_classroom: c.public_id }))
      expect(lines.join()).not.toMatch(new RegExp(`${c.link_token}|${String(student.contact).replace("+", "\\+")}`))
    }),
  )

  it(
    "une panne pendant l'entrée dans la nouvelle classe laisse l'ancienne ouverte, sans trace",
    inRollback(async () => {
      const { client, a, student, cascade } = await setup()
      vi.spyOn(MembershipRepository.prototype, "addPrimary").mockRejectedValue(new Error("panne"))
      expect((await client.post(CHANGE, cascade())).status).toBe(500)
      expect([await open(student), await moves()]).toEqual([[[a.id, "standard"]], []])
    }),
  )
})

it(
  "ADR-0095 §4.3 : les résultats suivent l'élève ; l'ancienne classe ne le liste plus, la nouvelle le compte comme nouveau",
  inRollback(async () => {
    const { client, a, c, cocody, viateur, level, student, cascade } = await setup()
    const material = await create("materials")
    const course = await create("courses", { status: "published", level_id: level.id, series_id: null, material_id: material.id })
    const essential = await create("essentials", { status: "published", course_id: course.id })
    const exercise = await exerciseWith({ essential_id: essential.id, title: "Fractions" }, 2)
    const teachingIn = async (school: { id: number }, classroom: { id: number; public_id: string }) => {
      const teacher = await clientFor(await teacherOf({ school, materials: [material], classrooms: [classroom] }))
      const work = await assignTo(classroom, exercise)
      const path = `/api/classrooms/${classroom.public_id}` as const
      const read = async () => {
        const page = await teacher.get<ClassroomModel>(path)
        const followUp = await teacher.get<AssignmentFollowUpModel>(`${path}/assignments/${work.public_id}`)
        expect([page.status, followUp.status]).toEqual([200, 200])
        const { students, newCount } = page.json.roster ?? { students: [], newCount: 0 }
        const { done: handedIn, present } = followUp.json.comprehension
        return { students: students.map(({ publicId }) => publicId), newCount, handedIn, present, pending: followUp.json.pendingCount }
      }
      return { work, read }
    }
    const [old, next] = [await teachingIn(cocody, a), await teachingIn(viateur, c)]
    const copy = await done(student.id, exercise.id, 75, { classroom_assignment_id: old.work.id })
    await attempt(copy)
    await recordMedal(copy)
    expect(await old.read()).toMatchObject({ students: [student.public_id], handedIn: 1, present: 1 })

    await client.post(CHANGE, cascade())

    const archive = (await client.get<StudentArchiveModel>("/api/students/archive")).json
    expect(archive.results.map(({ exerciseTitle, medal }) => [exerciseTitle, medal])).toEqual([["Fractions", "silver"]])
    expect(archive.classrooms.map(({ name, isCurrent }) => [name, isCurrent])).toEqual([
      ["2nde C", true],
      ["2nde A", false],
    ])
    expect(await old.read()).toEqual({ students: [], newCount: 0, handedIn: 0, present: 0, pending: 0 })
    expect(await next.read()).toEqual({ students: [student.public_id], newCount: 1, handedIn: 0, present: 1, pending: 1 })
  }),
)

it(
  "l'ancien établissement le compte parmi ses anciens élèves, pas le nouveau ; un changement dans le même établissement n'y paraît pas",
  inRollback(async () => {
    const { client, b, cocody, viateur, cascade } = await setup()
    const [left, joined] = [await direction(cocody), await direction(viateur)]
    const departed = async (admin: typeof left) => {
      const { json } = await admin.get<DepartedStudentsModel>("/api/school-admin/students/departed")
      return json.students.map(({ displayName, classroomName }) => [displayName.split(" ")[0], classroomName])
    }
    await client.post(CHANGE, cascade(b))
    expect(await departed(left)).toEqual([])
    await client.post(CHANGE, cascade())
    expect([await departed(left), await departed(joined)]).toEqual([[["Awa", "2nde B"]], []])
  }),
)

it(
  "sans classe active : « Choisis ta classe » partout, et l'envoi dit pourquoi",
  inRollback(async () => {
    const { client, a, student, cascade } = await setup()
    await archive(a.id)
    expect((await client.get(CHANGE)).json).toEqual(TO_CHOICE)
    expect((await client.get(confirm(cascade()))).json).toEqual(TO_CHOICE)
    const message = "Tu n'as pas de classe à quitter. Choisis ta classe."
    expect((await client.post(CHANGE, cascade())).json).toEqual({ ...TO_CHOICE, flash: { kind: "alert", message } })
    expect([await open(student), await moves()]).toEqual([[[a.id, "standard"]], []])
  }),
)

it(
  "réservé aux élèves",
  inRollback(async () => {
    const { c, cascade } = await setup()
    const refused = { visitor: 401, teacher: 403, school_admin: 403, team: 403 }
    await expectRights(`GET ${CHANGE}`, refused)
    await expectRights(`GET ${CONFIRM}?link_token=${c.link_token}`, refused)
    await expectRights(`POST ${CHANGE}`, refused, { body: cascade() })
    expect(await moves()).toEqual([])
  }),
)

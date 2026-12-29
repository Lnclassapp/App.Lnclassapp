import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { TeachersModel } from "#contracts/school-admin/teachers.ts"
import teacherHomes from "#server/api/classroom/teacher-homes.routes.ts"
import activity from "#server/api/school-admin/activities.routes.ts"
import departedTeachers from "#server/api/school-admin/departed-teachers.routes.ts"
import schools from "#server/api/school-admin/schools.routes.ts"
import routes from "#server/api/school-admin/teachers.routes.ts"
import {
  assignment,
  attach,
  classroom,
  create,
  done,
  type Id,
  level,
  material,
  school,
  student,
  teacher,
  update,
} from "../../../school/queries/support.ts"
import { type Client, clientFor, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf } from "../identity/support.ts"
import { seen } from "../teams/structure-support.ts"
import { assignmentOf, attachments, departures, FORBIDDEN, NOT_FOUND, notice, rankNoteOf } from "./people-support.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp([routes, activity, departedTeachers, schools, teacherHomes])

const PATH = "/api/school-admin/teachers"
const removal = (publicId: string) => `${PATH}/${publicId}/removal` as const
const detach = async (client: Client, { public_id }: { public_id: string }) => seen(await client.delete(`${PATH}/${public_id}`))
const read = async (client: Client) => (await client.get<TeachersModel>(PATH)).json
const detached = (name: string, count: string) => notice(`${name} a été retiré(e) de l'établissement. ${count}`)
const pendingFor = async ({ id }: Id) => {
  const user = await teacher({ school: null, first_name: "Paul", last_name: "Attente" })
  await create("school_join_requests", { teacher_id: user.id, school_id: id })
  return user
}

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  return { here, admin: await direction(here) }
}
/** GD-14 : déclarée dans deux classes, auteure de 3 devoirs actifs et d'un archivé, avec la copie d'un élève. */
async function withTeacher() {
  const base = await setup()
  const [first, second] = [
    await classroom({ school_id: base.here.id, name: "6ème 1" }),
    await classroom({ school_id: base.here.id, name: "6ème 2" }),
  ]
  const awa = await teacher({ school: base.here, first_name: "Awa", last_name: "Koné", classrooms: [first, second] })
  const active = []
  for (const room of [first, first, second]) active.push(await assignment(room, { assigned_by_id: awa.id }))
  const archivedBy = { status: "archived", archived_by_id: awa.id, archived_at: new Date() }
  const archived = await assignment(second, { assigned_by_id: awa.id, ...archivedBy })
  await done(await student({ classroom: first }), await create("exercises"))
  return { ...base, awa, active, archived }
}

describe("GET /school-admin/teachers", () => {
  it(
    "DS-06, DS-10, EPM-22 : par nom, matières dans leur ordre, classes par niveau ; ni anonymisé, ni en attente, ni d'ailleurs, ni contact",
    inRollback(async () => {
      const { here, admin } = await setup()
      const [pc, svt] = [await material("Physique-Chimie"), await material("SVT")]
      const at = async (name: string, position: number, room: string) =>
        classroom({ school_id: here.id, level_id: (await level(name, position)).id, name: room })
      const [second, final] = [await at("2nde", 5, "2nde C 1"), await at("Tle", 7, "Tle D 2")]
      const koneAttributes = { first_name: "Awa", last_name: "Koné", contact: "0701020304" }
      const awa = await teacher({ school: here, ...koneAttributes, materials: [pc, svt], classrooms: [final, second] })
      const idle = await teacher({ school: here, first_name: "Yao", last_name: "Brou", materials: [] })
      await teacher({ school: here, last_name: "Anonyme", anonymized_at: new Date() })
      await pendingFor(here)
      const elsewhere = await classroom({ name: "1ère A 3" })
      await teacher({ last_name: "Ailleurs", classrooms: [elsewhere] })
      const { status, json, text } = await admin.get(PATH)
      const badge = (name: string) => ({ name, category: "science" })
      expect([status, json]).toEqual([
        200,
        {
          schoolName: "Lycée Moderne de Bouaké",
          teachers: [
            { publicId: idle.public_id, name: "Yao Brou", materials: [], classroomNames: [] },
            {
              ...{ publicId: awa.public_id, name: "Awa Koné", materials: [badge("Physique-Chimie"), badge("SVT")] },
              classroomNames: ["2nde C 1", "Tle D 2"],
            },
          ],
          manageable: true,
          rankNote: null,
        },
      ])
      expect(text).not.toMatch(/Anonyme|Attente|Ailleurs|1ère A 3|0701020304/)
      expect(await read(await direction(await school()))).toMatchObject({ teachers: [], rankNote: null })
    }),
  )

  it(
    "GD-17, ED-33, ED-35 : « Retirer » n'est offert ni sur un établissement inactif, ni à la vie scolaire, qui sait pourquoi",
    inRollback(async () => {
      const { here } = await withTeacher()
      const offered = async (of: Id, position: "deputy" | "educator" | "secretary") => {
        const { teachers, manageable, rankNote } = await read(await direction(of, position))
        return [teachers.length, manageable, rankNote]
      }
      expect(await offered(here, "deputy")).toEqual([1, true, null])
      for (const position of ["educator", "secretary"] as const)
        expect(await offered(here, position)).toEqual([1, false, rankNoteOf(position)])
      expect(await offered(await school(), "educator")).toEqual([0, false, null])
      await update("schools", here.id, { status: "inactive" })
      for (const position of ["deputy", "educator"] as const) expect(await offered(here, position)).toEqual([1, false, null])
    }),
  )

  it(
    "DS-11 : droits",
    inRollback(() => expectOwnSchoolOnly(`GET ${PATH}`)),
  )
})

describe("GET /school-admin/teachers/:public_id/removal", () => {
  it(
    "GD-14 : le nom à confirmer, rien de plus",
    inRollback(async () => {
      const { admin, awa } = await withTeacher()
      const model = { publicId: awa.public_id, firstName: "Awa", name: "Awa Koné" }
      expect(seen(await admin.get(removal(awa.public_id)))).toEqual({ status: 200, json: model })
    }),
  )

  it(
    "d'ailleurs, inconnu, déjà retiré, en attente, anonymisé ou autre rôle : 404, sans rien lire de lui",
    inRollback(async () => {
      const { here, admin, awa: gone } = await withTeacher()
      expect((await detach(admin, gone)).status).toBe(200)
      const elsewhere = await teacher({ school: await school() })
      const anonymized = await teacher({ school: here, anonymized_at: new Date() })
      const learner = await student({ classroom: await classroom({ school_id: here.id }) })
      const targets = [{ public_id: "abcdefghijkmno" }, gone, elsewhere, anonymized, await pendingFor(here), learner, admin.user]
      for (const { public_id } of targets) {
        const { status, text } = await admin.get(removal(public_id))
        expect(status).toBe(404)
        expect(text).not.toContain("Koné")
      }
    }),
  )

  it(
    "inactif ou vie scolaire : 403 avant toute lecture, un inconnu aussi ; droits",
    inRollback(async () => {
      const { here, admin, awa } = await withTeacher()
      const educator = await direction(here, "educator")
      await expectOwnSchoolOnly(`GET ${removal(awa.public_id)}`)
      expect((await educator.get(removal(awa.public_id))).status).toBe(403)
      await update("schools", here.id, { status: "inactive" })
      for (const id of [awa.public_id, "abcdefghijkmno"]) {
        const { status, text } = await admin.get(removal(id))
        expect(status).toBe(403)
        expect(text).not.toContain("Koné")
      }
    }),
  )
})

describe("DELETE /school-admin/teachers/:public_id", () => {
  it(
    "GD-14 : devoirs actifs archivés par la direction ; classes, élèves, copies et compte intacts ; départ ouvert, tracé ; puis 404",
    inRollback(async () => {
      const { here, admin, awa, active, archived } = await withTeacher()
      const count = async () => {
        const rows = (table: "classrooms" | "classroom_students" | "exercise_sessions" | "users") =>
          db().selectFrom(table).select("id").execute()
        const found = [await rows("classrooms"), await rows("classroom_students"), await rows("exercise_sessions"), await rows("users")]
        return found.map(({ length }) => length)
      }
      const before = await count()
      expect(await detach(admin, awa)).toEqual(detached("Awa Koné", "3 devoirs archivés."))
      expect(await attachments(awa)).toEqual([])
      expect(await db().selectFrom("teacher_classrooms").select("id").where("teacher_id", "=", awa.id).execute()).toEqual([])
      for (const given of active)
        expect(await assignmentOf(given)).toMatchObject({
          ...{ status: "archived", archived_by_id: admin.user.id, archived_at: expect.any(Date) },
        })
      expect(await assignmentOf(archived)).toMatchObject({ status: "archived", archived_by_id: awa.id })
      expect(await count()).toEqual(before)
      const open = { school_id: here.id, detached_by_id: admin.user.id, reinstated_at: null }
      expect(await departures(awa)).toMatchObject([open])
      const metadata = { school_id: here.id, classrooms_count: 2, assignments_archived: 3 }
      const audit = { actor_id: admin.user.id, subject_type: "User", subject_id: awa.id, metadata }
      expect(await auditsOf("teacher.detached")).toMatchObject([audit])
      expect((await read(admin)).teachers).toEqual([])
      expect((await (await clientFor(awa)).get("/api/teachers")).json).toMatchObject({ redirect: "/account/pending" })

      expect(await detach(admin, awa)).toEqual(NOT_FOUND)
    }),
  )

  it(
    "sans devoir actif, l'avis le dit ; ED-35 : l'adjoint retire aussi",
    inRollback(async () => {
      const { here } = await setup()
      const yao = await teacher({ school: here, first_name: "Yao", last_name: "Brou" })
      expect(await detach(await direction(here, "deputy"), yao)).toEqual(detached("Yao Brou", "Aucun devoir archivé."))
    }),
  )

  it(
    "GD-16, GD-18 : d'un autre établissement ou en attente : 404, rien n'est écrit",
    inRollback(async () => {
      const { here, admin } = await setup()
      const other = await school()
      const elsewhere = await teacher({ school: other })
      const pending = await pendingFor(here)
      for (const target of [elsewhere, pending]) {
        expect(await detach(admin, target)).toEqual(NOT_FOUND)
        expect(await departures(target)).toEqual([])
      }
      expect(await attachments(elsewhere)).toEqual([[other.id, true]])
    }),
  )

  it(
    "GD-17, ED-31 : inactif ou vie scolaire : 403 ; droits ; il reste rattaché",
    inRollback(async () => {
      const { here, admin, awa } = await withTeacher()
      expect(await detach(await direction(here, "educator"), awa)).toEqual(FORBIDDEN)
      await expectOwnSchoolOnly(`DELETE ${PATH}/${awa.public_id}`)
      await update("schools", here.id, { status: "inactive" })
      expect(await detach(admin, awa)).toEqual(FORBIDDEN)
      expect(await attachments(awa)).toEqual([[here.id, true]])
    }),
  )
})

// ADR-0094 §4.6 : M. Koné enseigne dans A et dans B ; la direction de A ne voit rien de B.
describe("un enseignant de deux établissements", () => {
  async function shared() {
    const [a, b] = [await school({ name: "Lycée moderne d'Abobo" }), await school({ name: "Collège Saint-Michel" })]
    const [a3, b4] = [await classroom({ school_id: a.id, name: "3ème 1" }), await classroom({ school_id: b.id, name: "4ème 2" })]
    const kone = await teacher({ school: a, classrooms: [a3, b4], first_name: "Ibrahim", last_name: "Koné" })
    await attach(kone, b)
    const exercise = await create("exercises", { title: "Exercice de Saint-Michel" })
    const inB = await assignment(b4, { assigned_by_id: kone.id, assignable_id: exercise.id })
    return { a, b, b4, kone, inB, ofA: await direction(a), ofB: await direction(b) }
  }
  const classesOf = async (client: Client) => (await read(client)).teachers.map(({ name, classroomNames }) => [name, classroomNames])

  it(
    "ME-17 à ME-19 : aucune lecture de la direction de A ne montre quoi que ce soit de B ; B n'y voit que « 4ème 2 »",
    inRollback(async () => {
      const { b4, kone, ofA, ofB } = await shared()
      for (const path of ["/activity", "/teachers", `/teachers/${kone.public_id}/removal`, "/teachers/departed", "/school"]) {
        const { status, text } = await ofA.get(`/api/school-admin${path}`)
        expect(status, path).toBe(200)
        for (const marker of ["Saint-Michel", "4ème 2", b4.public_id]) expect(text, path).not.toContain(marker)
      }
      expect(await classesOf(ofA)).toEqual([["Ibrahim Koné", ["3ème 1"]]])
      expect(await classesOf(ofB)).toEqual([["Ibrahim Koné", ["4ème 2"]]])
    }),
  )

  it(
    "GD-15, ME-20 : retiré de A, il reste dans B, désormais principal, avec sa classe et son devoir actif",
    inRollback(async () => {
      const { b, kone, inB, ofA, ofB } = await shared()
      expect(await detach(ofA, kone)).toEqual(detached("Ibrahim Koné", "Aucun devoir archivé."))
      expect(await attachments(kone)).toEqual([[b.id, true]])
      expect((await assignmentOf(inB)).status).toBe("active")
      expect(await classesOf(ofB)).toEqual([["Ibrahim Koné", ["4ème 2"]]])
      const home = await (await clientFor(kone)).get("/api/teachers")
      expect(home.status).toBe(200)
      expect(home.text).toContain("4ème 2")
    }),
  )
})

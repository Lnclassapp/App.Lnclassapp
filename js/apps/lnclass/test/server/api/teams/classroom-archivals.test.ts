import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import routes from "#server/api/teams/classroom-archivals.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, classroomOf, daysAgo, enrol, outsiders, refusal, seen, structure, update } from "./structure-support.ts"

withDatabase()
testApp(routes)

type Target = { public_id: string }
const page = (school: Target, classroom: Target, action: string) =>
  `/teams/schools/${school.public_id}/classroom-archivals/${classroom.public_id}/${action}`
const path = (...given: Parameters<typeof page>) => `/api${page(...given)}` as const

async function setup() {
  const base = await structure()
  const { school, open } = base
  const classroom = await open("6ème 1")
  const teacher = await create("users", { role: "teacher" })
  const populate = async () => {
    await enrol(classroom, 3)
    await create("teacher_classrooms", { classroom_id: classroom.id, teacher_id: teacher.id })
    await create("classroom_assignments", { classroom_id: classroom.id, assigned_by_id: teacher.id })
  }
  const kept = async () => [
    (await db().selectFrom("classroom_students").select("id").where("left_at", "is", null).execute()).length,
    (await db().selectFrom("teacher_classrooms").select("id").execute()).length,
    (await db().selectFrom("classroom_assignments").select("id").where("status", "=", "active").execute()).length,
  ]
  return { ...base, classroom, populate, kept, archive: path(school, classroom, "archive"), restore: path(school, classroom, "restore") }
}

it(
  "seule l'équipe archive et restaure",
  inRollback(async () => {
    const { school, open, classroom, archive } = await setup()
    const archived = await open("6ème 2", "6eme", { status: "archived" })
    await expectRights(`PATCH ${archive}`, { ...outsiders, team: 200 })
    await expectRights(`PATCH ${path(school, archived, "restore")}`, { ...outsiders, team: 200 })
    expect([(await classroomOf(classroom)).status, (await classroomOf(archived)).status]).toEqual(["active", "archived"])
    expect(await audits()).toEqual([])
  }),
)

it(
  "établissement inconnu : 404 ; classe d'un autre établissement : introuvable, rien n'est écrit",
  inRollback(async () => {
    const { school, schoolWith, open, classroom } = await setup()
    const elsewhere = await open("6ème 9", "6eme", { school_id: (await schoolWith()).id })
    const member = await signInAs("team")
    expect((await member.patch(path({ public_id: "inconnu" }, classroom, "archive"))).status).toBe(404)
    for (const action of ["archive", "restore"])
      expect(seen(await member.patch(path(school, elsewhere, action)))).toEqual(refusal(404, "info", "Cette classe est introuvable.", true))
    expect((await classroomOf(elsewhere)).status).toBe("active")
    expect(await audits()).toEqual([])
  }),
)

it(
  "archiver une classe peuplée : datée, rien de perdu, tracé, et « Annuler » dans la notification",
  inRollback(async () => {
    const { school, classroom, populate, kept, archive } = await setup()
    await populate()
    const member = await signInAs("team")
    expect(seen(await member.patch(archive))).toEqual({
      status: 200,
      json: {
        flash: {
          kind: "notice",
          message: "Classe « 6ème 1 » archivée.",
          action: { label: "Annuler", href: page(school, classroom, "restore"), method: "patch" },
        },
      },
    })
    expect(await classroomOf(classroom)).toMatchObject({ status: "archived", archived_at: expect.any(Date) })
    expect(await kept()).toEqual([3, 1, 1])
    expect(await audits()).toEqual([
      {
        action: "school.changed",
        actor_id: member.user.id,
        subject_type: "School",
        subject_id: school.id,
        metadata: { change: "classroom_archived", classroom_public_id: classroom.public_id, name: "6ème 1" },
      },
    ])
  }),
)

it(
  "l'équipe archive aussi dans un établissement inactif",
  inRollback(async () => {
    const { school, classroom, archive } = await setup()
    await update("schools", school, { status: "inactive" })
    expect((await (await signInAs("team")).patch(archive)).status).toBe(200)
    expect((await classroomOf(classroom)).status).toBe("archived")
  }),
)

it(
  "double archivage : 422, message neutre, la date ne bouge pas, la page se relit",
  inRollback(async () => {
    const { classroom, archive } = await setup()
    await update("classrooms", classroom, { status: "archived", archived_at: daysAgo(2) })
    const { archived_at } = await classroomOf(classroom)
    const member = await signInAs("team")
    expect(seen(await member.patch(archive))).toEqual(refusal(422, "info", "Cette classe est déjà archivée.", true))
    expect((await classroomOf(classroom)).archived_at).toEqual(archived_at)
    expect(await audits()).toEqual([])
  }),
)

it(
  "restaurer : active, sans date, mêmes élèves ; une classe active ne se restaure pas",
  inRollback(async () => {
    const { classroom, populate, kept, restore } = await setup()
    await populate()
    await update("classrooms", classroom, { status: "archived", archived_at: daysAgo(0) })
    const member = await signInAs("team")
    expect(seen(await member.patch(restore))).toEqual({
      status: 200,
      json: { flash: { kind: "notice", message: "Classe « 6ème 1 » restaurée." } },
    })
    expect(await classroomOf(classroom)).toMatchObject({ status: "active", archived_at: null })
    expect(await kept()).toEqual([3, 1, 1])
    expect(await audits()).toMatchObject([{ metadata: { change: "classroom_restored" } }])
    expect(seen(await member.patch(restore))).toEqual(refusal(422, "info", "Cette classe n'est pas archivée.", true))
  }),
)

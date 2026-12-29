import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import routes from "#server/api/school-admin/classroom-archivals.routes.ts"
import { testApp, withDatabase } from "../../../support/index.ts"
import { audits, classroomOf, daysAgo, enrol, refusal, seen, structure, update } from "../teams/structure-support.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

type Target = { public_id: string }
const page = ({ public_id }: Target, action: string) => `/school-admin/school/classroom-archivals/${public_id}/${action}`
const path = (...given: Parameters<typeof page>) => `/api${page(...given)}` as const

async function setup() {
  const base = await structure()
  const { open } = base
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
  const head = (position?: Parameters<typeof direction>[1]) => direction(base.school, position)
  return { ...base, classroom, populate, kept, head }
}

it(
  "élève, enseignant, équipe et direction sans établissement : 403 ; visiteur : 401",
  inRollback(async () => {
    const { classroom, open } = await setup()
    const archived = await open("6ème 2", "6eme", { status: "archived" })
    await expectOwnSchoolOnly(`PATCH ${path(classroom, "archive")}`)
    await expectOwnSchoolOnly(`PATCH ${path(archived, "restore")}`)
    expect([(await classroomOf(classroom)).status, (await classroomOf(archived)).status]).toEqual(["active", "archived"])
    expect(await audits()).toEqual([])
  }),
)

it(
  "archiver : datée, membres et devoirs gardés, tracé ; « Annuler » mène à la restauration, sans dire l'établissement",
  inRollback(async () => {
    const { school, classroom, populate, kept, head } = await setup()
    await populate()
    const admin = await head()
    const reply = await admin.patch(path(classroom, "archive"))
    expect(seen(reply)).toEqual({
      status: 200,
      json: {
        flash: {
          kind: "notice",
          message: "Classe « 6ème 1 » archivée.",
          action: { label: "Annuler", href: page(classroom, "restore"), method: "patch" },
        },
      },
    })
    expect(reply.text).not.toContain(school.public_id)
    expect(await classroomOf(classroom)).toMatchObject({ status: "archived", archived_at: expect.any(Date) })
    expect(await kept()).toEqual([3, 1, 1])
    expect(await audits()).toEqual([
      {
        action: "school.changed",
        actor_id: admin.user.id,
        subject_type: "School",
        subject_id: school.id,
        metadata: { change: "classroom_archived", classroom_public_id: classroom.public_id, name: "6ème 1" },
      },
    ])
  }),
)

it(
  "restaurer : active, sans date, mêmes membres, tracé ; une classe active ne se restaure pas",
  inRollback(async () => {
    const { classroom, populate, kept, head } = await setup()
    await populate()
    await update("classrooms", classroom, { status: "archived", archived_at: daysAgo(2) })
    const admin = await head()
    expect(seen(await admin.patch(path(classroom, "restore")))).toEqual({
      status: 200,
      json: { flash: { kind: "notice", message: "Classe « 6ème 1 » restaurée." } },
    })
    expect(await classroomOf(classroom)).toMatchObject({ status: "active", archived_at: null })
    expect(await kept()).toEqual([3, 1, 1])
    expect(await audits()).toMatchObject([{ metadata: { change: "classroom_restored" } }])
    expect(seen(await admin.patch(path(classroom, "restore")))).toEqual(refusal(422, "info", "Cette classe n'est pas archivée.", true))
    expect(await audits()).toHaveLength(1)
  }),
)

it(
  "double archivage : message neutre, la date ne bouge pas, la page se relit",
  inRollback(async () => {
    const { classroom, head } = await setup()
    await update("classrooms", classroom, { status: "archived", archived_at: daysAgo(2) })
    const { archived_at } = await classroomOf(classroom)
    expect(seen(await (await head()).patch(path(classroom, "archive")))).toEqual(
      refusal(422, "info", "Cette classe est déjà archivée.", true),
    )
    expect((await classroomOf(classroom)).archived_at).toEqual(archived_at)
    expect(await audits()).toEqual([])
  }),
)

it(
  "autre établissement (même donné en paramètre), année passée, inconnue : 404, rien n'est écrit",
  inRollback(async () => {
    const { schoolWith, open, head } = await setup()
    const elsewhere = await schoolWith()
    const other = await open("6ème 1", "6eme", { school_id: elsewhere.id })
    const past = await open("6ème 1", "6eme", { school_year: "2020-2021" })
    const archived = await open("6ème 2", "6eme", { school_id: elsewhere.id, status: "archived" })
    const admin = await head()
    for (const target of [other, past, { public_id: "inconnue" }])
      expect((await admin.patch(path(target, "archive"), { school_public_id: elsewhere.public_id })).status).toBe(404)
    expect((await admin.patch(path(archived, "restore"))).status).toBe(404)
    const stored = await Promise.all([other, past, archived].map(classroomOf))
    expect(stored.map(({ status }) => status)).toEqual(["active", "active", "archived"])
    expect(await audits()).toEqual([])
  }),
)

it(
  "établissement inactif : ni archiver ni restaurer, 403, rien n'est écrit",
  inRollback(async () => {
    const { school, classroom, open, head } = await setup()
    await update("schools", school, { status: "inactive" })
    const archived = await open("6ème 2", "6eme", { status: "archived" })
    const admin = await head()
    expect((await admin.patch(path(classroom, "archive"))).status).toBe(403)
    expect((await admin.patch(path(archived, "restore"))).status).toBe(403)
    expect([(await classroomOf(classroom)).status, (await classroomOf(archived)).status]).toEqual(["active", "archived"])
    expect(await audits()).toEqual([])
  }),
)

it(
  "ED-30, ED-35 : la vie scolaire n'archive ni ne restaure ; le chef et son adjoint oui",
  inRollback(async () => {
    const { classroom, open, head } = await setup()
    const archived = await open("5ème 1", "5eme", { status: "archived" })
    for (const position of ["secretary", "educator"] as const) {
      const staff = await head(position)
      expect((await staff.patch(path(classroom, "archive"))).status).toBe(403)
      expect((await staff.patch(path(archived, "restore"))).status).toBe(403)
    }
    expect(await audits()).toEqual([])
    for (const position of ["head", "deputy"] as const) {
      const target = await open(`6ème ${position}`)
      expect((await (await head(position)).patch(path(target, "archive"))).status).toBe(200)
      expect((await classroomOf(target)).status).toBe("archived")
    }
  }),
)

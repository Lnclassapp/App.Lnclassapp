import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import shell from "#server/api/shared/shell.routes.ts"
import type { ShellModel } from "#web/lib/shell.ts"
import { type Client, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
beforeAll(() => void testApp(shell))

const read = async (client: Client, headers: Record<string, string> = {}): Promise<ShellModel> =>
  (await client.get<ShellModel>("/api/shell", { headers })).json

it(
  "un visiteur : le cadre public, sans personne ni clé d'appareil",
  inRollback(async () => {
    const model = await read(visitor())
    expect(model).toMatchObject({
      user: null,
      teacherSchools: [],
      studyRoom: false,
      crm: false,
      firstExercisePrompt: false,
      offlineKey: null,
      blog: false,
      publicPages: ["mission", "privacy", "terms", "sales_terms"],
      app: null,
      outdatedBrowser: false,
      clearCache: false,
    })
  }),
)

it(
  "un élève : sa classe et son établissement, la fenêtre du premier exercice, jamais un identifiant interne",
  inRollback(async () => {
    const student = await signInAs("student", { first_name: "Awa", last_name: "KONE", gender: "female" })
    const school = await create("schools", { name: "Lycée A", sigle: "LA" })
    const classroom = await create("classrooms", { school_id: school.id, name: "3ème B" })
    const enrollment = await create("classroom_students", { classroom_id: classroom.id, student_id: student.user.id, primary: true })
    const model = await read(student)
    expect(model.user).toEqual({
      name: "Awa KONE",
      role: "student",
      detail: "3ème B · Lycée A",
      avatarUrl: null,
      publicId: student.user.public_id,
      about: { gender: "female", classroom: "3ème B", material: null, school: "Lycée A", sigle: "LA", materialNames: null },
    })
    expect([model.firstExercisePrompt, model.offlineKey]).toEqual([true, expect.stringMatching(/^[\da-f]{16}$/)])

    // Une classe archivée n'est plus nommée ; une classe du pilote ouvre la salle de révision.
    await db().updateTable("classrooms").set({ study_room_pilot: true }).where("id", "=", classroom.id).execute()
    expect((await read(student)).studyRoom).toBe(true)
    await db().updateTable("classrooms").set({ status: "archived", archived_at: new Date() }).where("id", "=", classroom.id).execute()
    expect((await read(student)).user?.detail).toBeNull()
    expect(enrollment.student_id).toBe(student.user.id)
  }),
)

it(
  "un enseignant : ses matières et ses établissements, celui en cours marqué",
  inRollback(async () => {
    const school = await create("schools", { name: "Lycée A", sigle: "LA" })
    const teacher = await signInAs("teacher", {}, { schoolId: school.id })
    const other = await create("schools", { name: "Lycée B", sigle: null })
    await create("teacher_schools", { teacher_id: teacher.user.id, school_id: other.id, primary: false })
    const material = await create("materials", { name: "Mathématiques", shortname: "Maths" })
    await create("teacher_school_materials", { teacher_id: teacher.user.id, school_id: school.id, material_id: material.id })
    const { user, teacherSchools, crm, firstExercisePrompt } = await read(teacher)
    expect([user?.role, user?.about?.materialNames, user?.about?.school]).toEqual(["teacher", ["Mathématiques"], "Lycée A"])
    expect(teacherSchools).toEqual([
      { publicId: school.public_id, name: "Lycée A", sigle: "LA", current: true },
      { publicId: other.public_id, name: "Lycée B", sigle: null, current: false },
    ])
    expect([crm, firstExercisePrompt]).toEqual([false, false])
  }),
)

it(
  "« Relances » suit la fonction dans l'équipe ; avant le second facteur, le cadre est celui d'un visiteur",
  inRollback(async () => {
    const crmOf = async (team_role: string) => (await read(await signInAs("team", { team_role }))).crm
    expect([await crmOf("admin"), await crmOf("field"), await crmOf("content")]).toEqual([true, true, false])
    const { user, offlineKey } = await read(await signInAs("team", {}, { isVerified: false }))
    expect([user, offlineKey]).toEqual([null, null])
  }),
)

it(
  "le blog dès le premier article publié ; la coque Android et le navigateur trop ancien se reconnaissent",
  inRollback(async () => {
    await create("articles", { status: "published" })
    expect((await read(visitor())).blog).toBe(true)
    const app = "Mozilla/5.0 (Linux; Android 13; K) Chrome/120.0 Mobile Safari/537.36 Hotwire Native Android; LnclassTeacherAndroid/1.0"
    expect((await read(visitor(), { "User-Agent": app })).app).toBe("android_teacher")
    const old = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.0.0 Safari/537.36"
    expect((await read(visitor(), { "User-Agent": old })).outdatedBrowser).toBe(true)
  }),
)

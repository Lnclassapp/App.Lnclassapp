import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, it } from "vitest"
import profiles from "#server/api/identity/profiles.routes.ts"
import { config, configure } from "#server/config.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

const KEY = "cle-publique"
withDatabase()
beforeAll(() => {
  configure({ ...config(), push: { ...config().push, publicKey: KEY } })
  testApp(profiles)
})
afterAll(() => configure(null))

const account = { contact: "0701020304", created_at: new Date("2026-09-01T10:00:00Z") }
const shown = { photoUrl: null, groupedContact: "07 01 02 03 04", registeredOn: "2026-09-01" }

it(
  "tout compte connecté lit son profil, un visiteur non",
  inRollback(() => expectRights("GET /api/profile", { visitor: 401, student: 200, teacher: 200, school_admin: 200, team: 200 })),
)

it(
  "l'élève lit sa classe et son établissement, et jamais un autre compte",
  inRollback(async () => {
    const other = await create("users", { first_name: "Awa", last_name: "Traoré" })
    const student = await signInAs("student", { ...account, first_name: "Aya", last_name: "Koné" })
    const model = { role: "student", publicId: student.user.public_id, displayName: "Aya Koné", ...shown, push: null }
    const read = async () => (await student.get(`/api/profile?user_id=${other.id}&id=${other.public_id}`)).json
    expect(await read()).toEqual({ ...model, classroomName: null, schoolName: null })

    const school = await create("schools", { name: "Lycée Classique d'Abidjan" })
    const classroom = await create("classrooms", { school_id: school.id, name: "3e B" })
    await create("classroom_students", { classroom_id: classroom.id, student_id: student.user.id, primary: true })
    expect(await read()).toEqual({ ...model, classroomName: "3e B", schoolName: "Lycée Classique d'Abidjan" })
  }),
)

it(
  "la ligne « Notifications » attend un premier « Oui », et reste absente dans la coque Android ou sans clé",
  inRollback(async () => {
    const student = await signInAs("student")
    const push = async (agent = "Chrome") =>
      ((await student.get("/api/profile", { headers: { "User-Agent": agent } })).json as { push: unknown }).push
    expect(await push()).toBeNull()
    await create("push_subscriptions", { user_id: student.user.id })
    expect(await push()).toEqual({ vapidKey: KEY, state: "on" })
    expect(await push("Hotwire Native Android; LnclassStudentAndroid/1.0")).toBeNull()
    await create("push_preferences", { user_id: student.user.id, turned_off_at: new Date() })
    expect(await push()).toEqual({ vapidKey: KEY, state: "off" })
    configure({ ...config(), push: { ...config().push, publicKey: null } })
    expect(await push()).toBeNull()
    configure({ ...config(), push: { ...config().push, publicKey: KEY } })
  }),
)

it(
  "la ligne « Rappels » de l'enseignant se montre avant un premier « Oui », et reste absente dans la coque Android ou sans clé",
  inRollback(async () => {
    const teacher = await signInAs("teacher")
    const push = async (agent = "Chrome") =>
      ((await teacher.get("/api/profile", { headers: { "User-Agent": agent } })).json as { push: unknown }).push
    expect(await push()).toEqual({ vapidKey: KEY, state: "none" })
    expect(await push("Hotwire Native Android; LnclassStudentAndroid/1.0")).toBeNull()
    await create("push_subscriptions", { user_id: teacher.user.id })
    expect(await push()).toEqual({ vapidKey: KEY, state: "on" })
    await create("push_preferences", { user_id: teacher.user.id, turned_off_at: new Date() })
    expect(await push()).toEqual({ vapidKey: KEY, state: "off" })
    configure({ ...config(), push: { ...config().push, publicKey: null } })
    expect(await push()).toBeNull()
    configure({ ...config(), push: { ...config().push, publicKey: KEY } })
  }),
)

it(
  "l'enseignant lit ses matières ; la carte « Ambassadeur » vient au troisième collègue, pas au deuxième",
  inRollback(async () => {
    const teacher = await signInAs("teacher", { ...account, first_name: "Yao", last_name: "Kouassi" })
    const [teacher_id, school_id] = [teacher.user.id, teacher.schoolId ?? 0]
    const read = async () => (await teacher.get("/api/profile")).json
    const model = {
      role: "teacher",
      displayName: "Yao Kouassi",
      ...shown,
      materialNames: [],
      ambassadorOf: null,
      push: { vapidKey: KEY, state: "none" },
    }
    expect(await read()).toEqual(model)

    const { id: material_id } = await create("materials", { name: "SVT" })
    await create("teacher_school_materials", { teacher_id, school_id, material_id })
    const refer = async () =>
      create("referrals", {
        referrer_id: teacher_id,
        referee_id: (await create("users", { role: "teacher" })).id,
        school_id,
        source: "link",
      })
    await refer()
    await refer()
    expect(await read()).toEqual({ ...model, materialNames: ["SVT"] })
    await refer()
    expect(await read()).toEqual({ ...model, materialNames: ["SVT"], ambassadorOf: 3 })

    await db().deleteFrom("teacher_school_materials").where("teacher_id", "=", teacher_id).execute()
    await db().deleteFrom("teacher_schools").where("teacher_id", "=", teacher_id).execute()
    expect(await read()).toEqual({ redirect: "/account/pending" })
  }),
)

it(
  "la direction lit son établissement, l'équipe son rôle",
  inRollback(async () => {
    const school = await create("schools", { name: "Lycée Moderne de Bouaké" })
    const names = { first_name: "Adjoua", last_name: "Bamba" }
    const admin = await signInAs("school_admin", { ...account, ...names }, { schoolId: school.id })
    const model = { displayName: "Adjoua Bamba", ...shown }
    expect((await admin.get("/api/profile")).json).toEqual({ ...model, role: "school_admin", schoolName: school.name })
    const member = await signInAs("team", { ...account, ...names, contact: "0701020305", team_role: "content" })
    expect((await member.get("/api/profile")).json).toEqual({
      ...model,
      groupedContact: "07 01 02 03 05",
      role: "team",
      teamRole: "content",
    })
  }),
)

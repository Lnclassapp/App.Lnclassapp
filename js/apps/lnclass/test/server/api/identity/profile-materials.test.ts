import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import profileMaterials from "#server/api/identity/profile-materials.routes.ts"
import { type Client, expectRights, type SignedInClient, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
beforeAll(() => void testApp(profileMaterials))

const material = (name: string, shortname: string) => create("materials", { name, shortname })
async function teacherWithTwo() {
  const [pc, svt, maths] = [await material("Physique-Chimie", "PC"), await material("SVT", "SVT"), await material("Mathématiques", "Maths")]
  const school = await create("schools", { name: "Lycée A" })
  const teacher = await signInAs("teacher", {}, { schoolId: school.id })
  await teach(teacher, school.id, [pc, svt])
  return { teacher, school, pc, svt, maths }
}
async function teach({ user }: SignedInClient, schoolId: number, materials: { id: number }[]) {
  for (const { id } of materials) await create("teacher_school_materials", { teacher_id: user.id, school_id: schoolId, material_id: id })
}
const save = (client: Client, slugs: string[], entry: object = {}) =>
  client.patch("/api/profile/materials", { material_slugs: ["", ...slugs], ...entry })
const taught = async ({ user }: SignedInClient, schoolId: number) =>
  (
    await db()
      .selectFrom("teacher_school_materials as taught")
      .innerJoin("materials", "materials.id", "taught.material_id")
      .select("materials.slug")
      .where("taught.teacher_id", "=", user.id)
      .where("taught.school_id", "=", schoolId)
      .orderBy("taught.created_at")
      .orderBy("taught.id")
      .execute()
  ).map(({ slug }) => slug)
const audits = () => db().selectFrom("audit_events").select("actor_id").where("action", "=", "profile.materials_changed").execute()

it(
  "réservé à l'enseignant d'un établissement ; sans établissement, il attend",
  inRollback(async () => {
    const rights = { visitor: 401, student: 403, teacher: 200, school_admin: 403, team: 403 }
    await expectRights("GET /api/profile/materials", rights)
    await expectRights("GET /api/profile/materials/edit", rights)
    await expectRights("PATCH /api/profile/materials", { ...rights, teacher: 422 }, { body: { material_slugs: ["latin"] } })
    const pending = await signInAs("teacher", {}, { schoolId: null })
    const { slug } = await material("SVT", "SVT")
    for (const { json } of [await pending.get("/api/profile/materials"), await save(pending, [slug])])
      expect(json).toEqual({ redirect: "/account/pending" })
    expect(await db().selectFrom("teacher_school_materials").selectAll().execute()).toEqual([])
    expect(await audits()).toEqual([])
  }),
)

it(
  "l'écran liste ses matières ; la fenêtre les propose toutes, les siennes cochées",
  inRollback(async () => {
    const { teacher, pc, svt, maths } = await teacherWithTwo()
    expect((await teacher.get("/api/profile/materials")).json).toEqual({
      materials: [pc, svt].map(({ slug, name, shortname }) => ({ slug, name, shortname })),
    })
    const { options, ...edit } = (await teacher.get("/api/profile/materials/edit")).json as { options: object[] }
    expect(edit).toEqual({ schoolName: "Lycée A", values: { material_slugs: [pc.slug, svt.slug] } })
    expect(options).toEqual([maths, pc, svt].map(({ slug, name }) => ({ slug, name })))
  }),
)

it(
  "une troisième matière est écrite dans l'ordre envoyé, et tracée",
  inRollback(async () => {
    const { teacher, school, pc, svt, maths } = await teacherWithTwo()
    const { status, json } = await save(teacher, [pc.slug, svt.slug, maths.slug])
    expect([status, json]).toEqual([200, { flash: { kind: "notice", message: "Vos matières sont enregistrées." } }])
    expect(await taught(teacher, school.id)).toEqual([pc.slug, svt.slug, maths.slug])
    expect(await audits()).toEqual([{ actor_id: teacher.user.id }])
  }),
)

it(
  "aucune, quatre, une inconnue, ou un texte forgé : refusées sous les cases, rien n'est écrit",
  inRollback(async () => {
    const { teacher, school, pc, svt, maths } = await teacherWithTwo()
    const fourth = await material("Anglais", "Ang")
    const cases: [unknown, string][] = [
      [[""], "Gardez au moins une matière."],
      [[pc, svt, maths, fourth].map(({ slug }) => slug), "3 matières au plus."],
      [["latin"], "Cette matière n'existe plus. Rechargez la page."],
      ["forged", "Cette matière n'existe plus. Rechargez la page."],
    ]
    const bodies = cases.map(([material_slugs, message]) => [{ material_slugs }, message] as const)
    for (const [body, message] of [...bodies, ['"forged"', "Gardez au moins une matière."] as const]) {
      const { status, json } = await teacher.patch("/api/profile/materials", body)
      expect([status, json]).toEqual([422, { errors: { material_slugs: [message] } }])
    }
    expect(await taught(teacher, school.id)).toEqual([pc.slug, svt.slug])
    expect(await audits()).toEqual([])
  }),
)

it(
  "seule la liste de l'établissement en cours change",
  inRollback(async () => {
    const { teacher, school, pc, svt, maths } = await teacherWithTwo()
    const other = await create("schools", { name: "Lycée B" })
    await create("teacher_schools", { teacher_id: teacher.user.id, school_id: other.id, primary: false })
    await teach(teacher, other.id, [svt])
    await db().updateTable("sessions").set({ current_school_id: other.id }).where("user_id", "=", teacher.user.id).execute()
    expect((await save(teacher, [maths.slug])).status).toBe(200)
    expect(await taught(teacher, other.id)).toEqual([maths.slug])
    expect(await taught(teacher, school.id)).toEqual([pc.slug, svt.slug])
  }),
)

it(
  "« Retirer » garde les autres, ne touche aucun exercice assigné et revient à l'écran ; la dernière reste",
  inRollback(async () => {
    const { teacher, school, svt } = await teacherWithTwo()
    const classroom = await create("classrooms", { school_id: school.id })
    const assignment = await create("classroom_assignments", { classroom_id: classroom.id, assigned_by_id: teacher.user.id })
    const removal = { screen: "removal" }
    expect((await save(teacher, [svt.slug], removal)).json).toEqual({
      redirect: "/profile/materials",
      flash: { kind: "notice", message: "Matière retirée." },
    })
    expect(await taught(teacher, school.id)).toEqual([svt.slug])
    const { status } = await db()
      .selectFrom("classroom_assignments")
      .select("status")
      .where("id", "=", assignment.id)
      .executeTakeFirstOrThrow()
    expect(status).toBe("active")
    expect((await save(teacher, [], removal)).json).toEqual({ errors: { material_slugs: ["Gardez au moins une matière."] } })
    expect(await taught(teacher, school.id)).toEqual([svt.slug])
  }),
)

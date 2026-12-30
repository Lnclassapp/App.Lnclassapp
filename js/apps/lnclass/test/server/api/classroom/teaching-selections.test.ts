import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { describe, expect } from "vitest"
import type { TeachingSelectionModel } from "#contracts/classroom/teaching-selections.ts"
import type { TeachingReply } from "#contracts/classroom/teachings.ts"
import onboardings from "#server/api/classroom/teacher-onboardings.routes.ts"
import selections from "#server/api/classroom/teaching-selections.routes.ts"
import teachings from "#server/api/classroom/teachings.routes.ts"
import { done, exerciseWith, student, update } from "../../../assessment/queries/support.ts"
import { createClassroom, createLevel } from "../../../catalog/queries/support.ts"
import { assign, databaseAt, declare, teacherOf, test } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, expectRights, signInAs, testApp } from "../../../support/index.ts"

databaseAt("2026-12-01T10:00:00Z")
testApp([selections, teachings, onboardings])

type Id = { id: number }
type Classroom = { public_id: string }
const PAGE = "/api/teachers/classrooms"
const ONBOARDING = "/api/teachers/onboarding"
const pathOf = ({ public_id }: Classroom) => `${PAGE}/${public_id}/teaching` as const
const select = async (client: Client) => (await client.get<TeachingSelectionModel>(PAGE)).json
const declaredBy = async ({ id }: Id) => {
  const rows = await db()
    .selectFrom("teacher_classrooms")
    .where("teacher_id", "=", id)
    .orderBy("classroom_id")
    .select("classroom_id")
    .execute()
  return rows.map(({ classroom_id }) => classroom_id)
}
const isOnboarded = async ({ id }: Id) => {
  const profile = await db()
    .selectFrom("teacher_profiles")
    .where("user_id", "=", id)
    .select("onboarding_completed_at as at")
    .executeTakeFirstOrThrow()
  return profile.at !== null
}

async function world() {
  const school = await create("schools", { name: "Lycée Classique d'Abidjan" })
  const [sixth, third] = [await createLevel("6ème", 901), await createLevel("3ème", 904)]
  const open = (level: Id, name: string, given: object = {}) =>
    createClassroom({ school_id: school.id, level_id: level.id, name, ...given })
  const [sixth1, sixth2, thirdB] = [await open(sixth, "6ème 1"), await open(sixth, "6ème 2"), await open(third, "3ème B")]
  const teacher = await teacherOf({ school, onboarded: false })
  return { school, sixth, open, sixth1, sixth2, thirdB, teacher, client: await clientFor(teacher) }
}

describe("GET /teachers/classrooms", () => {
  test("les classes par niveau, chacune dans son état, et le compteur", async () => {
    const { sixth1, sixth2, thirdB, teacher, client } = await world()
    await declare(teacher, thirdB)
    expect(await select(client)).toEqual({
      schoolLabel: "Lycée Classique d'Abidjan",
      onboarded: false,
      declaredCount: 1,
      levels: [
        {
          name: "6ème",
          classrooms: [
            { publicId: sixth1.public_id, name: "6ème 1", declared: false },
            { publicId: sixth2.public_id, name: "6ème 2", declared: false },
          ],
        },
        { name: "3ème", classrooms: [{ publicId: thirdB.public_id, name: "3ème B", declared: true }] },
      ],
    })
  })

  test("l'établissement par son sigle, sinon son nom ; la configuration terminée se dit ; une école sans classe, une liste vide", async () => {
    const { school, client } = await world()
    await update("schools", school.id, { sigle: "LCA" })
    expect((await select(client)).schoolLabel).toBe("LCA")
    const onboarded = await teacherOf({ school: await create("schools") })
    expect(await select(await clientFor(onboarded))).toMatchObject({ onboarded: true, levels: [], declaredCount: 0 })
  })

  test("les droits ; un enseignant sans établissement va à l'écran d'attente, sur les trois adresses", async () => {
    const { sixth1 } = await world()
    const rights = { visitor: 401, student: 403, school_admin: 403, team: 403 }
    await expectRights(`GET ${PAGE}`, { ...rights, teacher: 200 })
    await expectRights(`POST ${ONBOARDING}`, rights)
    await expectRights(`POST ${pathOf(sixth1)}`, rights)
    await expectRights(`DELETE ${pathOf(sixth1)}`, rights)
    const lost = await signInAs("teacher", {}, { schoolId: null })
    for (const reply of [await lost.get(PAGE), await lost.post(ONBOARDING), await lost.post(pathOf(sixth1))])
      expect(reply.json).toMatchObject({ redirect: "/account/pending" })
    expect(await declaredBy(lost.user)).toEqual([])
  })
})

describe("la bascule d'une classe", () => {
  test("déclarer rend la bascule cochée et le compteur ; deux fois, une seule déclaration", async () => {
    const { sixth1, teacher, client } = await world()
    for (let time = 0; time < 2; time++) {
      const { status, json } = await client.post<TeachingReply>(pathOf(sixth1))
      expect(status).toBe(200)
      expect(json).toEqual({ classroom: { publicId: sixth1.public_id, name: "6ème 1", declared: true }, declaredCount: 1 })
    }
    expect(await declaredBy(teacher)).toEqual([sixth1.id])
  })

  test("se retirer rend la bascule vide, et garde les devoirs et les copies", async () => {
    const { sixth1, sixth2, teacher, client } = await world()
    await declare(teacher, sixth1, sixth2)
    const exercise = await exerciseWith()
    const work = await assign(sixth1, exercise, { assigned_by_id: teacher.id })
    const copy = await done((await student(sixth1.id)).id, exercise.id, 80)
    const { json } = await client.delete<TeachingReply>(pathOf(sixth1))
    expect(json).toEqual({ classroom: { publicId: sixth1.public_id, name: "6ème 1", declared: false }, declaredCount: 1 })
    expect(await declaredBy(teacher)).toEqual([sixth2.id])
    const kept = [
      await db().selectFrom("classroom_assignments").where("id", "=", work.id).select("id").executeTakeFirst(),
      await db().selectFrom("exercise_sessions").where("id", "=", copy.id).select("id").executeTakeFirst(),
    ]
    expect(kept).toEqual([{ id: work.id }, { id: copy.id }])
  })

  test("UDR-0098 : une classe d'un autre établissement est refusée en disant quoi faire, sans rien changer", async () => {
    const { sixth, teacher, client } = await world()
    const elsewhere = await createClassroom({ school_id: (await create("schools")).id, level_id: sixth.id, name: "6ème 1" })
    const { status, json } = await client.post(pathOf(elsewhere))
    expect(status).toBe(403)
    expect(json).toMatchObject({ flash: { kind: "alert", message: expect.stringMatching(/établissement/) } })
    expect(await declaredBy(teacher)).toEqual([])
  })

  test("audit B-013 : une classe archivée ne se déclare plus, mais on peut la quitter ; inconnue, 404", async () => {
    const { sixth, open, teacher, client } = await world()
    const archived = await open(sixth, "6ème 9", { status: "archived", archived_at: new Date() })
    await declare(teacher, archived)
    expect((await client.post(pathOf(archived))).status).toBe(403)
    expect(await declaredBy(teacher)).toEqual([archived.id])
    expect((await client.delete(pathOf(archived))).status).toBe(200)
    expect(await declaredBy(teacher)).toEqual([])
    expect((await client.post(`${PAGE}/inconnue/teaching`)).status).toBe(404)
  })
})

describe("POST /teachers/onboarding", () => {
  test("avec des classes : la configuration est gardée, et l'accueil s'ouvre", async () => {
    const { sixth1, thirdB, teacher, client } = await world()
    await declare(teacher, sixth1, thirdB)
    expect(await isOnboarded(teacher)).toBe(false)
    const { status, json } = await client.post(ONBOARDING)
    expect(status).toBe(200)
    expect(json).toEqual({
      redirect: "/teachers",
      flash: { kind: "notice", message: "Vos classes sont enregistrées. Bienvenue dans votre espace !" },
    })
    expect(await isOnboarded(teacher)).toBe(true)
    expect(await declaredBy(teacher)).toEqual([sixth1.id, thirdB.id])
    // Tout décocher ensuite ne la défait pas.
    for (const classroom of [sixth1, thirdB]) await client.delete(pathOf(classroom))
    expect(await isOnboarded(teacher)).toBe(true)
  })

  test("sans classe : 422 avec la raison, rien n'est gardé", async () => {
    const { teacher, client } = await world()
    const { status, json } = await client.post<{ errors: { base: string[] } }>(ONBOARDING)
    expect(status).toBe(422)
    expect(json.errors.base).toEqual(["Sélectionnez au moins une classe."])
    expect(await isOnboarded(teacher)).toBe(false)
  })
})

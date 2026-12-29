import { create } from "@lnclass/db/testing"
import { describe, expect } from "vitest"
import type { PosterModel } from "#contracts/classroom/posters.ts"
import type { SchoolPostersModel } from "#contracts/classroom/school-posters.ts"
import posters from "#server/api/classroom/posters.routes.ts"
import schoolPosters from "#server/api/classroom/school-posters.routes.ts"
import { student } from "../../../assessment/queries/support.ts"
import { createClassroom, createLevel } from "../../../catalog/queries/support.ts"
import { databaseAt, teacherOf, test } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, expectRights, signInAs, testApp } from "../../../support/index.ts"

databaseAt("2026-12-01T10:00:00Z")
testApp([posters, schoolPosters])

const direction = (school: { id: number }) => signInAs("school_admin", {}, { schoolId: school.id })
const lycee = () => create("schools", { name: "Lycée Classique d'Abidjan" })

describe("GET /classrooms/:public_id/poster", () => {
  const poster = (client: Client, publicId: string) => client.get<PosterModel>(`/api/classrooms/${publicId}/poster`)

  test("l'affiche : classe, établissement et lien, pour l'enseignant, l'équipe et la direction", async () => {
    const school = await lycee()
    const classroom = await createClassroom({ school_id: school.id, name: "3e 2" })
    const teacher = await teacherOf({ school, classrooms: [classroom] })
    for (const client of [await clientFor(teacher), await signInAs("team"), await direction(school)]) {
      const { status, json } = await poster(client, classroom.public_id)
      expect(status).toBe(200)
      expect(json).toEqual({
        classroomPublicId: classroom.public_id,
        poster: { classroomName: "3e 2", schoolName: school.name, joinUrl: `http://localhost/c/${classroom.link_token}` },
      })
    }
  })

  test("enseignant d'une autre classe 404, élève 403, visiteur 401 ; classe archivée ou inconnue 404", async () => {
    const school = await lycee()
    const classroom = await createClassroom({ school_id: school.id })
    const colleague = await teacherOf({ school, classrooms: [await createClassroom({ school_id: school.id })] })
    expect((await poster(await clientFor(colleague), classroom.public_id)).status).toBe(404)
    expect((await poster(await clientFor(await student(classroom.id)), classroom.public_id)).status).toBe(403)
    await expectRights(`GET /api/classrooms/${classroom.public_id}/poster`, { visitor: 401, school_admin: 404 })
    const archived = await createClassroom({ school_id: school.id, status: "archived", archived_at: new Date() })
    const team = await signInAs("team")
    for (const publicId of [archived.public_id, "inconnue"]) expect((await poster(team, publicId)).status).toBe(404)
  })
})

describe("les affiches d'un établissement", () => {
  const OWN = "/api/school-admin/posters"
  const pathOf = ({ public_id }: { public_id: string }) => `/api/schools/${public_id}/posters`
  async function openSchool() {
    const school = await lycee()
    const [sixth, third] = [await createLevel("Niveau A", 901), await createLevel("Niveau B", 904)]
    const open = (level: { id: number }, name: string, given = {}) =>
      createClassroom({ school_id: school.id, level_id: level.id, name, ...given })
    const tokens = new Map<string, string>()
    for (const [level, name] of [
      [third, "3e 1"],
      [sixth, "6e 2"],
      [sixth, "6e 1"],
    ] as const)
      tokens.set(name, (await open(level, name)).link_token)
    await open(sixth, "6e 0", { status: "archived", archived_at: new Date() })
    await open(sixth, "6e 9", { school_year: "2020-2021" })
    const sheets = ["6e 1", "6e 2", "3e 1"].map((name) => ({
      classroomName: name,
      schoolName: school.name,
      joinUrl: `http://localhost/c/${tokens.get(name)}`,
    }))
    return { school, sheets }
  }

  test("une feuille par classe ouverte de l'année, par niveau puis par nom ; retour selon le rôle", async () => {
    const { school, sheets } = await openSchool()
    const admin = await direction(school)
    const own = { schoolName: school.name, backHref: "/school-admin/school", posters: sheets }
    expect((await admin.get(pathOf(school))).json).toEqual(own)
    const { json, text } = await admin.get(OWN)
    expect(json).toEqual(own)
    expect(text).not.toContain(school.public_id)
    const team = await (await signInAs("team")).get(pathOf(school))
    expect(team.json).toEqual({ ...own, backHref: `/teams/schools/${school.public_id}` })
  })

  test("enseignant de l'établissement ou autre direction 404, élève 403, visiteur 401 ; inconnu, ou sans établissement : 404", async () => {
    const { school } = await openSchool()
    const rights = { visitor: 401, student: 403, teacher: 404 }
    await expectRights(`GET ${pathOf(school)}` as "GET /", { ...rights, school_admin: 404 })
    await expectRights(`GET ${pathOf(school)}` as "GET /", { teacher: 404 }, { options: { schoolId: school.id } })
    await expectRights(`GET ${OWN}`, { ...rights, school_admin: 200, team: 404 })
    await expectRights("GET /api/schools/inconnu/posters", { team: 404 })
  })

  test("sans classe ouverte : aucune feuille", async () => {
    const { status, json } = await (await signInAs("team")).get<SchoolPostersModel>(pathOf(await create("schools")))
    expect([status, json.posters]).toEqual([200, []])
  })
})

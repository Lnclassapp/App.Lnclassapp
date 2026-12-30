import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { PhotoVersions } from "#server/infrastructure/identity/queries/photo-versions.ts"
import { ShellUserAbout, ShellUserQuery } from "#server/infrastructure/identity/queries/shell-user-query.ts"
import {
  addTeacherSchool,
  attachPhoto,
  classroom,
  countQueries,
  defined,
  joinClassroom,
  leaveClassrooms,
  material,
  person,
  pupilOf,
  school,
  schoolAdmin,
  student,
  teacher,
  withDatabase,
  withPhotoFolder,
} from "./support.ts"

withDatabase()
withPhotoFolder()
type Id = { id: number }
const shell = async ({ id: userId }: Id, currentSchoolId: number | null = null) =>
  defined(await new ShellUserQuery().call({ userId, currentSchoolId }))
const detail = async (user: Id, currentSchool?: Id) => (await shell(user, currentSchool?.id)).detail

describe("ShellUserQuery", () => {
  it(
    "un élève : sa classe et son établissement ; le sigle à part, absent du détail",
    inRollback(async () => {
      const lycee = await school("Lycée classique d'Abidjan", { sigle: "LCA" })
      const awa = await pupilOf(await classroom({ school: lycee, name: "Tle D 1" }), {
        first_name: "Awa",
        last_name: "Koné",
        gender: "female",
      })

      expect(await shell(awa)).toStrictEqual({
        name: "Awa Koné",
        role: "student",
        detail: "Tle D 1 · Lycée classique d'Abidjan",
        publicId: awa.public_id,
        photoVersion: null,
        about: new ShellUserAbout({ gender: "female", classroom: "Tle D 1", school: "Lycée classique d'Abidjan", sigle: "LCA" }),
      })
    }),
  )

  it(
    "UDR-0128 : les éléments séparés, avec le genre, sans requête de plus",
    inRollback(async () => {
      const user = await teacher({
        school: await school("Lycée moderne de Cocody"),
        materials: [await material("Mathématiques")],
        gender: "male",
      })
      const admin = await schoolAdmin({ school: await school("Collège Notre-Dame"), gender: "female" })
      const pupil = await pupilOf(await classroom({ name: "Tle D 1" }))

      expect(await countQueries(() => shell(user))).toBe(3)
      expect(await countQueries(() => shell(admin))).toBe(2)
      expect(await countQueries(() => shell(pupil))).toBe(2)
      expect((await shell(user)).about).toEqual(
        new ShellUserAbout({
          gender: "male",
          material: "Mathématiques",
          materialNames: ["Mathématiques"],
          school: "Lycée moderne de Cocody",
        }),
      )
      expect((await shell(admin)).about).toEqual(new ShellUserAbout({ gender: "female", school: "Collège Notre-Dame" }))
      expect((await shell(await person("team", { gender: "female" }))).about).toEqual(new ShellUserAbout({ gender: "female" }))
    }),
  )

  it(
    "une classe archivée n'est plus nommée, et revient une fois restaurée (ADR-0088)",
    inRollback(async () => {
      const room = await classroom({ name: "Tle D 1" })
      const pupil = await pupilOf(room)
      const repository = new ClassroomRepository()

      await repository.archive({ id: room.id, at: new Date() })
      expect(await detail(pupil)).toBeNull()
      await repository.restore({ id: room.id, at: new Date() })
      expect(await detail(pupil)).toMatch(/^Tle D 1 · /)
    }),
  )

  it(
    "une ancienne classe archivée et une principale active : l'active ; sans classe, aucun détail",
    inRollback(async () => {
      const pupil = await student()
      expect(await detail(pupil)).toBeNull()
      await joinClassroom(pupil, await classroom({ name: "Tle D 1", status: "archived" }), { primary: false })
      await joinClassroom(pupil, await classroom({ name: "Tle D 2" }))
      expect(await detail(pupil)).toMatch(/^Tle D 2 · /)
      await leaveClassrooms(pupil)
      expect(await detail(pupil)).toBeNull()
    }),
  )

  it(
    "ME-08, EPM-14 : l'établissement courant et ses seules matières ; un établissement quitté rend le principal",
    inRollback(async () => {
      const [pc, svt] = [await material("Physique-Chimie", "PC"), await material("SVT", "SVT")]
      const [primary, other] = [await school("Lycée A"), await school("Lycée B")]
      const user = await teacher({ school: primary, materials: [pc, svt] })
      await addTeacherSchool(user, other, { materials: [svt] })

      expect(await detail(user)).toBe("PC, SVT · Lycée A")
      expect(await detail(user, primary)).toBe("PC, SVT · Lycée A")
      expect(await detail(user, other)).toBe("SVT · Lycée B")
      expect(await detail(user, await school())).toBe("PC, SVT · Lycée A")
      expect(await detail(await teacher({ school: null }))).toBeNull()
    }),
  )

  it(
    "l'équipe n'a pas de détail, un compte inconnu ne rend rien",
    inRollback(async () => {
      const kam = await person("team", { first_name: "Kam", last_name: "Kara" })
      expect(await shell(kam)).toMatchObject({ name: "Kam Kara", role: "team", detail: null, photoVersion: null })
      expect(await new ShellUserQuery().call({ userId: 0 })).toBeNull()
    }),
  )

  it("un compte avec photo donne son id public et la version de sa photo (ADR-0060)", async () => {
    const pupil = await student()
    await attachPhoto(pupil)
    const version = defined((await PhotoVersions.for({ userIds: [pupil.id] })).get(pupil.id))
    expect(await shell(pupil)).toMatchObject({ publicId: pupil.public_id, photoVersion: version })
  })
})

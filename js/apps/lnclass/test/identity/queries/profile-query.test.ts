import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { PhotoVersions } from "#server/infrastructure/identity/queries/photo-versions.ts"
import { ProfileQuery } from "#server/infrastructure/identity/queries/profile-query.ts"
import {
  addTeacherSchool,
  attachPhoto,
  classroom,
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
const profile = async ({ id: userId }: { id: number }, currentSchoolId: number | null = null) =>
  defined(await new ProfileQuery().call({ userId, currentSchoolId }))
const place = async (user: { id: number }) => {
  const { classroomName, schoolName } = await profile(user)
  return [classroomName, schoolName]
}

describe("ProfileQuery", () => {
  it(
    "un élève : nom, numéro, classe principale, établissement et date d'inscription",
    inRollback(async () => {
      const room = await classroom({ name: "Tle D 1", school: await school("Lycée Classique d'Abidjan") })
      const aya = await pupilOf(room, {
        first_name: "Aya",
        last_name: "Koné",
        contact: "0701020304",
        created_at: new Date("2026-09-01T23:30:00Z"),
      })
      await pupilOf(await classroom({ name: "Autre" }))

      const row = await profile(aya)

      expect(row).toEqual({
        firstName: "Aya",
        lastName: "Koné",
        contact: "0701020304",
        role: "student",
        teamRole: null,
        classroomName: "Tle D 1",
        schoolName: "Lycée Classique d'Abidjan",
        materials: [],
        registeredOn: "2026-09-01",
        publicId: aya.public_id,
        photoVersion: null,
      })
      expect([row.displayName, row.groupedContact]).toEqual(["Aya Koné", "07 01 02 03 04"])
    }),
  )

  it(
    "sans classe principale, ou sorti d'elle, ni classe ni établissement, même avec une classe secondaire",
    inRollback(async () => {
      const left = await pupilOf(await classroom({ name: "3e A" }))
      await leaveClassrooms(left)
      expect(await place(left)).toEqual([null, null])
      await joinClassroom(left, await classroom({ name: "3e B" }), { primary: false })
      expect(await place(left)).toEqual([null, null])
      expect(await place(await student())).toEqual([null, null])
    }),
  )

  it(
    "un élève qui a changé d'établissement : celui de sa nouvelle classe principale",
    inRollback(async () => {
      const pupil = await pupilOf(await classroom({ school: await school("École A"), name: "3e A" }))
      await leaveClassrooms(pupil)
      await joinClassroom(pupil, await classroom({ school: await school("École B"), name: "3e B" }))
      expect(await place(pupil)).toEqual(["3e B", "École B"])
    }),
  )

  it(
    "un enseignant : son établissement principal et ses matières",
    inRollback(async () => {
      const user = await teacher({ school: await school("Lycée moderne de Cocody"), materials: [await material("SVT")] })
      const row = await profile(user)
      expect([row.role, row.schoolName, row.materials.map(({ name }) => name), row.classroomName]).toEqual([
        "teacher",
        "Lycée moderne de Cocody",
        ["SVT"],
        null,
      ])
    }),
  )

  it(
    "un enseignant de deux établissements : le courant et ses matières, dans l'ordre (ADR-0094 §4.6, UDR-0125)",
    inRollback(async () => {
      const [pc, svt] = [await material("Physique-Chimie"), await material("SVT")]
      const [first, other] = [await school("Lycée moderne d'Abobo"), await school("Collège Saint-Michel")]
      const user = await teacher({ school: first, materials: [svt, pc] })
      await addTeacherSchool(user, other, { materials: [pc] })
      const shown = async (id?: number) => {
        const row = await profile(user, id)
        return [row.schoolName, row.materials.map(({ slug }) => slug)]
      }

      expect(await shown(first.id)).toEqual(["Lycée moderne d'Abobo", [svt.slug, pc.slug]])
      expect(await shown(other.id)).toEqual(["Collège Saint-Michel", [pc.slug]])
      expect(await shown()).toEqual(["Lycée moderne d'Abobo", [svt.slug, pc.slug]])
      expect((await profile(await teacher({ school: null }))).materials).toEqual([])
    }),
  )

  it(
    "l'équipe : son sous-rôle ; la direction : son établissement s'il existe ; un compte inconnu : rien",
    inRollback(async () => {
      expect(await profile(await person("team", { team_role: "content" }))).toMatchObject({ role: "team", teamRole: "content" })
      expect(await profile(await person("school_admin"))).toMatchObject({ role: "school_admin", schoolName: null, materials: [] })
      expect(await profile(await schoolAdmin({ school: await school("Collège Notre-Dame") }))).toMatchObject({
        schoolName: "Collège Notre-Dame",
      })
      expect(await new ProfileQuery().call({ userId: 0 })).toBeNull()
    }),
  )

  it("la version de la photo quand il y en a une (ADR-0060)", async () => {
    const pupil = await student()
    await attachPhoto(pupil)
    const version = defined((await PhotoVersions.for({ userIds: [pupil.id] })).get(pupil.id))
    expect(await profile(pupil)).toMatchObject({ publicId: pupil.public_id, photoVersion: version })
  })
})

import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { ClassroomChangePreviewQuery } from "#server/infrastructure/classroom/queries/classroom-change-preview-query.ts"
import { ClassroomCourseQuery } from "#server/infrastructure/classroom/queries/classroom-course-query.ts"
import { ClassroomHeaderQuery } from "#server/infrastructure/classroom/queries/classroom-header-query.ts"
import { ClassroomSettingsQuery } from "#server/infrastructure/classroom/queries/classroom-settings-query.ts"

const NOW = new Date("2026-11-16T12:00:00Z")
let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(async () => {
  vi.useRealTimers()
  await database.drop()
})
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
})

describe("ClassroomChangePreviewQuery", () => {
  const query = new ClassroomChangePreviewQuery()
  async function setup() {
    const drena = await create("drenas", { name: "Abidjan 1" })
    const cocody = await create("schools", { drena_id: drena.id, name: "Lycée Moderne de Cocody" })
    const viateur = await create("schools", { drena_id: drena.id, name: "Collège Saint-Viateur" })
    const level = await create("levels", { name: "2nde" })
    const a = await create("classrooms", { school_id: cocody.id, level_id: level.id, name: "2nde A" })
    const c = await create("classrooms", { school_id: viateur.id, level_id: level.id, name: "2nde C", max_students: 1 })
    const chosen = (input: object = {}) =>
      query.chosen({ schoolPublicId: viateur.public_id, levelSlug: level.slug, classroomPublicId: c.public_id, ...input })
    return { drena, cocody, viateur, level, a, c, chosen }
  }

  it(
    "current : la classe principale active de l'élève, son établissement et les identifiants de la cascade",
    inRollback(async () => {
      const { drena, cocody, level, a } = await setup()
      const { student_id } = await create("classroom_students", { classroom_id: a.id, primary: true })

      expect(await query.current({ studentId: student_id })).toEqual({
        publicId: a.public_id,
        name: "2nde A",
        levelName: "2nde",
        levelSlug: level.slug,
        schoolName: "Lycée Moderne de Cocody",
        schoolPublicId: cocody.public_id,
        drenaPublicId: drena.public_id,
        full: false,
      })
    }),
  )

  it(
    "current : rien pour un élève parti, dont la classe est archivée, ou dont ce n'est pas la classe principale",
    inRollback(async () => {
      const { a } = await setup()
      const archived = await create("classrooms", { status: "archived" })
      const students = [
        await create("classroom_students", { classroom_id: archived.id, primary: true }),
        await create("classroom_students", { classroom_id: a.id, primary: true, left_at: NOW }),
        await create("classroom_students", { classroom_id: a.id, primary: false }),
      ]
      for (const { student_id } of students) expect(await query.current({ studentId: student_id })).toBeNull()
    }),
  )

  it(
    "chosen : la classe que la cascade propose, « complète » au plafond",
    inRollback(async () => {
      const { c, chosen } = await setup()
      expect(await chosen()).toMatchObject({ name: "2nde C", schoolName: "Collège Saint-Viateur", full: false })
      await create("classroom_students", { classroom_id: c.id })
      expect((await chosen())?.full).toBe(true)
    }),
  )

  it(
    "chosen : rien hors de la cascade (établissement, niveau, année, archivée, établissement inactif, sans classe)",
    inRollback(async () => {
      const { cocody, viateur, level, chosen } = await setup()
      const inactive = await create("schools", { status: "inactive" })
      const classroom = async (attributes: object) =>
        (await create("classrooms", { school_id: viateur.id, level_id: level.id, ...attributes })).public_id
      const cases = [
        { schoolPublicId: cocody.public_id },
        { levelSlug: (await create("levels")).slug },
        { classroomPublicId: await classroom({ school_year: "2020-2021" }) },
        { classroomPublicId: await classroom({ status: "archived" }) },
        { classroomPublicId: await classroom({ school_id: inactive.id }), schoolPublicId: inactive.public_id },
        { classroomPublicId: null },
      ]
      for (const input of cases) expect(await chosen(input), JSON.stringify(input)).toBeNull()
    }),
  )

  it(
    "linked : la classe d'un lien valide ; rien pour une archivée, un établissement inactif ou sans jeton ; isArchivedLink dit le motif",
    inRollback(async () => {
      const { c } = await setup()
      const inactive = await create("schools", { status: "inactive" })
      const archived = await create("classrooms", { status: "archived" })
      const lost = await create("classrooms", { status: "archived", school_id: inactive.id })

      expect((await query.linked({ token: c.link_token }))?.name).toBe("2nde C")
      expect(await query.linked({ token: archived.link_token })).toBeNull()
      expect(await query.linked({ token: (await create("classrooms", { school_id: inactive.id })).link_token })).toBeNull()
      expect(await query.linked({ token: null })).toBeNull()
      const reasons = await Promise.all(
        [archived.link_token, lost.link_token, c.link_token, null].map((token) => query.isArchivedLink({ token })),
      )
      expect(reasons).toEqual([true, false, false, false])
    }),
  )
})

describe("ClassroomCourseQuery", () => {
  async function setup() {
    const level = await create("levels", { name: "Tle" })
    const series = await create("series", { name: "D" })
    const material = await create("materials", { name: "SVT", category: "science" })
    const classroom = await create("classrooms", { name: "Tle D 1", level_id: level.id, series_id: series.id })
    const course = (attributes: object = {}) =>
      create("courses", { level_id: level.id, series_id: series.id, material_id: material.id, status: "published", ...attributes })
    const read = (courseSlug: string, classroomPublicId = classroom.public_id) =>
      new ClassroomCourseQuery().call({ classroomPublicId, courseSlug })
    return { classroom, course, read }
  }

  it(
    "la classe et l'en-tête du cours, avec ou sans série",
    inRollback(async () => {
      const { classroom, course, read } = await setup()
      const genetics = await course({ name: "Génétique et évolution", subtitle: "Du gène à l'espèce" })
      expect(await read(genetics.slug)).toEqual({
        classroomPublicId: classroom.public_id,
        classroomName: "Tle D 1",
        course: {
          slug: genetics.slug,
          name: "Génétique et évolution",
          subtitle: "Du gène à l'espèce",
          levelName: "Tle",
          seriesName: "D",
          materialName: "SVT",
          materialCategory: "science",
        },
      })
      expect((await read((await course({ series_id: null })).slug))?.course.seriesName).toBeNull()
    }),
  )

  it(
    "null : autre niveau, autre série, cours ou classe inconnus, cours non publié",
    inRollback(async () => {
      const { course, read } = await setup()
      const others = [
        await course({ level_id: (await create("levels")).id, series_id: null }),
        await course({ series_id: (await create("series", { name: "C" })).id }),
        await course({ status: "draft" }),
        await course({ status: "archived" }),
      ]
      for (const slug of [...others.map((other) => other.slug), "inconnu"]) expect(await read(slug), slug).toBeNull()
      expect(await read((await course()).slug, "inconnue")).toBeNull()
    }),
  )

  it(
    "une classe sans série ne lit que les cours sans série",
    inRollback(async () => {
      const { course, read } = await setup()
      const [withSeries, without] = [await course(), await course({ series_id: null })]
      const classroom = await create("classrooms", { level_id: withSeries.level_id })
      expect(await read(withSeries.slug, classroom.public_id)).toBeNull()
      expect(await read(without.slug, classroom.public_id)).not.toBeNull()
    }),
  )
})

describe("ClassroomHeaderQuery", () => {
  const read = (publicId: string) => new ClassroomHeaderQuery().call({ publicId })

  it(
    "les libellés, le lien, le code, l'établissement et les faits des policies",
    inRollback(async () => {
      const school = await create("schools", { name: "Lycée Classique" })
      const level = await create("levels", { name: "Tle" })
      const series = await create("series", { name: "D" })
      const classroom = await create("classrooms", {
        school_id: school.id,
        level_id: level.id,
        series_id: series.id,
        name: "Tle D 1",
        max_students: 60,
      })
      const present = await create("classroom_students", { classroom_id: classroom.id })
      await create("classroom_students", { classroom_id: classroom.id, left_at: NOW })
      const { teacher_id } = await create("teacher_classrooms", { classroom_id: classroom.id })

      expect({ ...(await read(classroom.public_id)) }).toEqual({
        id: classroom.id,
        publicId: classroom.public_id,
        name: "Tle D 1",
        levelName: "Tle",
        seriesName: "D",
        schoolId: school.id,
        schoolName: "Lycée Classique",
        schoolPublicId: school.public_id,
        schoolYear: "2026-2027",
        status: "active",
        linkToken: classroom.link_token,
        joinCode: classroom.join_code,
        maxStudents: 60,
        activeStudentsCount: 1,
        teacherIds: [teacher_id],
        studentIds: [present.student_id],
      })
    }),
  )

  it(
    "une classe sans série, sans élève ni enseignant ; une classe inconnue : null",
    inRollback(async () => {
      const row = await read((await create("classrooms")).public_id)
      expect(row).toMatchObject({ seriesName: null, activeStudentsCount: 0, studentIds: [], teacherIds: [] })
      expect(await read("inconnue")).toBeNull()
    }),
  )

  it(
    "IL-12 : le lien est montré à l'enseignant de la classe, à sa direction et à l'équipe, à personne d'autre ; jamais sur une archivée",
    inRollback(async () => {
      const { teacher_id, classroom_id } = await create("teacher_classrooms")
      const { public_id, school_id } = await db()
        .selectFrom("classrooms")
        .where("id", "=", classroom_id)
        .selectAll()
        .executeTakeFirstOrThrow()
      const { student_id } = await create("classroom_students", { classroom_id })
      const row = await read(public_id)
      const archived = await read((await create("classrooms", { status: "archived" })).public_id)
      const team = new Actor({ userId: 1, role: "team" })

      expect(row?.isLinkShownTo(new Actor({ userId: teacher_id, role: "teacher", schoolId: school_id }))).toBe(true)
      expect(row?.isLinkShownTo(new Actor({ userId: 1, role: "school_admin", schoolId: school_id }))).toBe(true)
      expect(row?.isLinkShownTo(team)).toBe(true)
      expect(row?.isLinkShownTo(new Actor({ userId: teacher_id + 1, role: "teacher", schoolId: school_id }))).toBe(false)
      expect(row?.isLinkShownTo(new Actor({ userId: 1, role: "school_admin", schoolId: school_id + 1 }))).toBe(false)
      expect(row?.isLinkShownTo(new Actor({ userId: student_id, role: "student" }))).toBe(false)
      expect(row?.isLinkShownTo(null)).toBe(false)
      expect(archived?.isLinkShownTo(team)).toBe(false)
    }),
  )
})

describe("ClassroomSettingsQuery", () => {
  async function setup(attributes: object) {
    const level = await create("levels", { name: "Tle" })
    return { level, classroom: await create("classrooms", { level_id: level.id, ...attributes }) }
  }
  const read = (publicId: string, school: { id: number } | { publicId: string }) => new ClassroomSettingsQuery().call({ publicId, school })

  it(
    "préfixe du barème, suffixe, plafond, effectif présent et place du suffixe",
    inRollback(async () => {
      const school = await create("schools")
      const series = await create("series", { name: "D" })
      const { level, classroom } = await setup({ school_id: school.id, series_id: series.id, name: "Tle D Bilingue", max_students: 90 })
      for (const left_at of [null, null, NOW]) await create("classroom_students", { classroom_id: classroom.id, left_at })

      const row = await read(classroom.public_id, { publicId: school.public_id })
      expect(row).toMatchObject({
        publicId: classroom.public_id,
        name: "Tle D Bilingue",
        prefix: "Tle D",
        levelSlug: level.slug,
        maxStudents: 90,
        headcount: 2,
      })
      expect([row?.suffix, row?.suffixMax, row?.isFreeName, row?.isArchived]).toEqual(["Bilingue", 9, false, false])
    }),
  )

  it(
    "un nom libre n'a pas de suffixe ; une classe archivée se lit, marquée",
    inRollback(async () => {
      const { classroom } = await setup({ name: "Bilingue", status: "archived" })
      const row = await read(classroom.public_id, { id: classroom.school_id })
      expect([row?.prefix, row?.suffix, row?.isFreeName, row?.isArchived]).toEqual(["Tle", "", true, true])
    }),
  )

  it(
    "rien hors de l'établissement donné ni de l'année en cours",
    inRollback(async () => {
      const { classroom } = await setup({})
      const past = await create("classrooms", { school_year: "2020-2021" })
      expect(await read(classroom.public_id, { id: classroom.school_id })).not.toBeNull()
      expect(await read(classroom.public_id, { id: classroom.school_id + 1 })).toBeNull()
      expect(await read(past.public_id, { id: past.school_id })).toBeNull()
      expect(await read("inconnu", { id: classroom.school_id })).toBeNull()
    }),
  )
})

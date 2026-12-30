import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { Course } from "@lnclass/domain/catalog/entities/course"
import { courseKey } from "@lnclass/domain/catalog/ports/course-repository-port"
import { expect, test } from "vitest"
import { CourseRepository } from "#server/infrastructure/catalog/repositories/course-repository.ts"
import {
  assign,
  at,
  contentAuthor,
  countQueries,
  courseText,
  createClassroom,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSeries,
  defined,
  exerciseOf,
  later,
  lessonWide,
  row,
  testDatabase,
} from "./support.ts"

testDatabase()
const repository = new CourseRepository()

type Given = Partial<ConstructorParameters<typeof Course>[0]>
async function taxonomy() {
  const [level, material, author] = [await createLevel(), await createMaterial(), await contentAuthor()]
  const course = (given: Given = {}): Course =>
    new Course({
      name: "Génétique",
      subtitle: "Hérédité",
      status: "draft",
      levelId: level.id,
      materialId: material.id,
      authorId: author.id,
      content: "<p>La <strong>méiose</strong>.</p>",
      ...given,
    })
  const created = async (given: Given = {}): Promise<Course> => {
    const result = await repository.create({ course: course(given) })
    if (!result.ok) throw new Error(result.code)
    return result.value
  }
  /** Le cours enregistré, avec d'autres valeurs. */
  const changed = ({ id, slug, name, subtitle, seriesId, content }: Course, given: Given): Course =>
    course({ id, slug, name, subtitle, seriesId, content, ...given })
  return { level, material, author, course, created, changed }
}

test(
  "crée un cours brouillon avec son contenu riche, puis le relit par slug",
  inRollback(async () => {
    const { level, material, author, created } = await taxonomy()
    const { slug } = await created()
    const found = defined(await repository.findBySlug({ slug }))

    expect(found).toBeInstanceOf(Course)
    expect([found.slug, found.name, found.subtitle, found.status]).toEqual(["genetique", "Génétique", "Hérédité", "draft"])
    expect([found.levelId, found.materialId, found.seriesId, found.authorId]).toEqual([level.id, material.id, null, author.id])
    expect(found.content).toBe("<p>La <strong>méiose</strong>.</p>")
    expect(await courseText(found.id)).toBe("<p>La <strong>méiose</strong>.</p>")
    expect(await repository.findBySlug({ slug: "inconnu" })).toBeNull()
  }),
)

test(
  "le contenu saisi est assaini à la création comme à la modification",
  inRollback(async () => {
    const { created, changed } = await taxonomy()
    const content = `<p onclick="x()">A<script>alert(1)</script></p><action-text-attachment sgid="x"></action-text-attachment>`
    const course = await created({ content })
    expect(course.content).toBe("<p>A</p>")

    await repository.update({ course: changed(course, { content: `<a href="javascript:alert(1)">B</a>` }) })
    expect((await repository.findBySlug({ slug: course.slug }))?.content).toBe("<a>B</a>")
  }),
)

test(
  "garde le slug et le statut fournis ; un cours sans contenu se relit sans contenu",
  inRollback(async () => {
    const { created } = await taxonomy()
    const course = await created({ slug: "genetique-tle-d", status: "published", content: null })

    expect([course.slug, course.status, course.content]).toEqual(["genetique-tle-d", "published", null])
    expect((await repository.findBySlug({ slug: "genetique-tle-d" }))?.content).toBeNull()
  }),
)

test(
  "un nom déjà pris pour le même niveau, la même matière et la même série donne conflict",
  inRollback(async () => {
    const { course, created } = await taxonomy()
    const seriesId = (await createSeries()).id
    await created({ seriesId })

    expect(await repository.create({ course: course({ seriesId }) })).toEqual({ ok: false, code: "conflict", errors: { name: ["taken"] } })
    expect((await created()).slug).toBe("genetique-2")
  }),
)

test(
  "met à jour le cours et son contenu sans changer le slug",
  inRollback(async () => {
    const { created, changed } = await taxonomy()
    const seriesId = (await createSeries()).id
    const course = changed(await created(), { name: "Génétique humaine", content: "<p>Nouveau</p>", seriesId })
    const result = await repository.update({ course })

    const updated = result.ok ? result.value : null
    expect([updated?.slug, updated?.name, updated?.content, updated?.seriesId]).toEqual([
      "genetique",
      "Génétique humaine",
      "<p>Nouveau</p>",
      seriesId,
    ])
  }),
)

test(
  "une mise à jour vers un nom pris donne conflict",
  inRollback(async () => {
    const { created, changed } = await taxonomy()
    await created({ name: "Mitose" })
    const course = changed(await created(), { name: "Mitose" })

    expect(await repository.update({ course })).toMatchObject({ ok: false, errors: { name: ["taken"] } })
  }),
)

test(
  "publier pose published_at, archiver archived_at, republier garde la première date",
  inRollback(async () => {
    const { id } = await createCourse({ status: "draft" })
    const dates = async () => {
      const { status, published_at, archived_at } = await row("courses", id)
      return [status, published_at, archived_at]
    }
    await repository.transition({ id, to: "published", at })
    await repository.transition({ id, to: "archived", at: later(1) })
    expect(await dates()).toEqual(["archived", at, later(1)])

    await repository.transition({ id, to: "published", at: later(2) })
    expect(await dates()).toEqual(["published", at, null])
    await expect(repository.transition({ id, to: "draft", at })).rejects.toThrow(RangeError)
  }),
)

test(
  "assignedClassroomLevels : une entrée par classe assignée, assignations actives seulement, en une requête",
  inRollback(async () => {
    const { level, material } = await taxonomy()
    const series = await createSeries()
    const course = await createCourse({ level, material, series })
    const first = await exerciseOf(await createEssential(course))
    const second = await exerciseOf(await createEssential(course))
    const classroom = (levelId: number, seriesId: number | null = null) => createClassroom({ level_id: levelId, series_id: seriesId })
    const tleD1 = await classroom(level.id, series.id)
    for (const exercise of [first, second]) await assign(tleD1, exercise)
    await assign(await classroom(level.id, series.id), first)
    await assign(await classroom(level.id), second)
    const archived = await assign(await classroom((await createLevel()).id), first)
    await db().updateTable("classroom_assignments").set({ status: "archived", archived_at: at }).where("id", "=", archived.id).execute()
    await assign(await classroom((await createLevel()).id), await exerciseOf(await createEssential(await createCourse())))

    let levels: readonly (readonly [number, number | null])[] = []
    const queries = await countQueries(async () => {
      levels = await repository.assignedClassroomLevels({ id: course.id })
    })
    expect(queries).toBe(1)
    expect(levels.toSorted(([, a], [, b]) => (b ?? 0) - (a ?? 0))).toEqual([
      [level.id, series.id],
      [level.id, series.id],
      [level.id, null],
    ])
    expect(await repository.assignedClassroomLevels({ id: (await createCourse()).id })).toEqual([])
  }),
)

test(
  "assignedClassroomLevels : un exercice de toute la leçon rend le niveau de la classe",
  inRollback(async () => {
    const course = await createCourse()
    const classroom = await createClassroom({ level_id: course.level_id })
    await assign(classroom, await lessonWide(course))

    expect(await repository.assignedClassroomLevels({ id: course.id })).toEqual([[course.level_id, null]])
  }),
)

test(
  "statusForUpdate rend le statut de la leçon et ceux de ses contenus, null sans leçon",
  inRollback(async () => {
    const course = await createCourse({ status: "draft" })
    await exerciseOf(await createEssential(course, { status: "published" }), { status: "draft" })
    const status = await repository.statusForUpdate({ id: course.id })

    expect(status?.course).toBe("draft")
    expect(status?.contents.toSorted()).toEqual(["draft", "published"])
    expect(await repository.statusForUpdate({ id: course.id + 1_000_000 })).toBeNull()
  }),
)

test(
  "donne les clés de doublon et les slugs pris",
  inRollback(async () => {
    const series = await createSeries()
    const course = await createCourse({ series, name: "Génétique  et Évolution" })
    const key = courseKey("genetique et evolution", { levelId: course.level_id, materialId: course.material_id, seriesId: series.id })

    expect(key).toContain("genetiqueetevolution")
    expect(await repository.existingKeys()).toEqual(new Set([key]))
    expect(await repository.takenSlugs()).toEqual(new Set([course.slug]))
    expect((await repository.idsByKey()).get(key)).toBe(course.id)
    expect((await repository.slugsByKey()).get(key)).toBe(course.slug)
  }),
)

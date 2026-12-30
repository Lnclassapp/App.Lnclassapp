import { describe, expect, it } from "vitest"
import { Course } from "../../../src/catalog/entities/course.ts"
import { Essential } from "../../../src/catalog/entities/essential.ts"
import { StudentActivity } from "../../../src/catalog/entities/student-activity.ts"
import { Subject } from "../../../src/catalog/entities/subject.ts"

/** Leçon, notion, sujet de devoir, et les traces d'élèves qui empêchent de supprimer une leçon. */
type Changes<Entity extends abstract new (...args: never) => unknown> = Partial<ConstructorParameters<Entity>[0]>

describe("Course", () => {
  const build = (changes: Changes<typeof Course> = {}) =>
    new Course({ name: "  Génétique   humaine ", subtitle: " ", levelId: 1, materialId: 2, status: "draft", ...changes })

  it("garde la casse du nom, espaces resserrés", () => {
    const course = build({ name: " SVT  et génétique " })
    expect([course.isValid, course.name, course.subtitle]).toEqual([true, "SVT et génétique", null])
    expect(build({ subtitle: null }).subtitle).toBeNull()
  })

  it.each([
    [{ name: null }, "name"],
    [{ name: "a".repeat(201) }, "name"],
    [{ subtitle: "a".repeat(151) }, "subtitle"],
    [{ levelId: null }, "level_id"],
    [{ materialId: null }, "material_id"],
    [{ status: "publié" }, "status"],
  ])("refuse %j", (changes, attribute) => {
    // Un statut hors liste ne vient que d'une base abîmée : le type l'interdit, la règle le refuse.
    expect(Object.keys(build(changes as Changes<typeof Course>).errors.toRecord())).toEqual([attribute])
  })

  it("sa chaîne est publiée s'il l'est", () =>
    expect([build({ status: "published" }), build()].map((course) => course.isReadableChainPublished)).toEqual([true, false]))
})

describe("Essential", () => {
  const build = (changes: Changes<typeof Essential> = {}) =>
    new Essential({
      ...{ id: 1, slug: "mitose", name: " Mitose ", subtitle: " La division ", courseId: 1, position: 1 },
      ...{ status: "published", courseStatus: "published" },
      ...changes,
    })

  it("une fiche complète est valide", () => {
    const essential = build()
    expect([essential.isValid, essential.name, essential.subtitle]).toEqual([true, "Mitose", "La division"])
    expect(build({ subtitle: null }).subtitle).toBeNull()
  })

  it.each([
    [{ name: "" }, "name"],
    [{ name: null }, "name"],
    [{ name: "a".repeat(151) }, "name"],
    [{ subtitle: "a".repeat(151) }, "subtitle"],
    [{ courseId: null }, "course_id"],
    [{ status: "brouillon" }, "status"],
  ])("refuse %j", (changes, attribute) =>
    expect(Object.keys(build(changes as Changes<typeof Essential>).errors.toRecord())).toEqual([attribute]),
  )

  it("lisible seulement si elle et son cours sont publiés", () =>
    expect([build(), build({ courseStatus: "draft" }), build({ status: "archived" })].map((item) => item.isReadableChainPublished)).toEqual(
      [true, false, false],
    ))
})

describe("Subject", () => {
  const build = (changes: Changes<typeof Subject> = {}) =>
    new Subject({ courseId: 1, position: 1, title: "Sujet 1 · Thalès", notions: "Thalès, proportionnalité", ...changes })

  it.each<[string, Changes<typeof Subject>]>([
    ["complet", {}],
    ["au titre de 200 caractères", { title: "a".repeat(200) }],
    ["aux notions de 600 caractères", { notions: "a".repeat(600) }],
  ])("un sujet %s est valide", (_, changes) => expect(build(changes).isValid).toBe(true))

  it.each<Changes<typeof Subject>>([
    { title: " " },
    { title: "a".repeat(201) },
    { title: null },
    { notions: "" },
    { notions: "a".repeat(601) },
    { notions: null },
    { courseId: null },
    { position: 0 },
    { position: null },
  ])("refuse %j", (changes) => expect(build(changes).isValid).toBe(false))

  it("le titre est resserré, un texte absent reste absent, le HTML n'est pas interprété", () => {
    expect(build({ title: "  Sujet 1 ·   Thalès " }).title).toBe("Sujet 1 · Thalès")
    expect([build({ title: null }).title, build({ notions: null }).notions]).toEqual([null, null])
    expect(build({ notions: "<script>x</script>" }).notions).toBe("<script>x</script>")
  })
})

it("StudentActivity : une seule trace, de n'importe quelle source, suffit", () => {
  const none = { sessions: 0, attempts: 0, badges: 0, reads: 0, gaps: 0, offlinePacks: 0, assignments: 0 }
  expect(StudentActivity.none().isAny).toBe(false)
  for (const source of Object.keys(none)) expect(new StudentActivity({ ...none, [source]: 1 }).isAny, source).toBe(true)
})

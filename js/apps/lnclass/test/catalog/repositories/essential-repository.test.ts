import { transaction } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { Essential } from "@lnclass/domain/catalog/entities/essential"
import { essentialKey } from "@lnclass/domain/catalog/ports/essential-repository-port"
import { expect, test } from "vitest"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { at, createCourse, createEssential, defined, later, race, row, testDatabase } from "./support.ts"

testDatabase()
const repository = new EssentialRepository()

// Menace n° 15 : le verrou de la ligne est tenu jusqu'à la fin de la transaction.
test("lock verrouille la ligne de la fiche : une seconde transaction attend", async () => {
  const { id } = await createEssential(await createCourse(), { status: "draft" })
  const lock = () => transaction(() => repository.lock({ id }))

  await expect(race(lock, lock)).resolves.toHaveLength(2)
})

test(
  "relit une fiche par slug avec le statut du cours",
  inRollback(async () => {
    const course = await createCourse()
    const { slug } = await createEssential(course, { name: "La mitose", status: "draft" })
    const found = defined(await repository.findBySlug({ slug }))

    expect(found).toBeInstanceOf(Essential)
    expect([found.slug, found.name, found.position, found.status]).toEqual([slug, "La mitose", 1, "draft"])
    expect([found.courseId, found.courseStatus]).toEqual([course.id, "published"])
    expect(await repository.findBySlug({ slug: "inconnu" })).toBeNull()
  }),
)

test(
  "publier pose published_at, archiver archived_at, republier garde la première date",
  inRollback(async () => {
    const { id } = await createEssential(await createCourse(), { status: "draft" })
    const dates = async () => {
      const { status, published_at, archived_at } = await row("essentials", id)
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
  "donne les clés de doublon des cours demandés ou de tous, la position suivante et les slugs pris",
  inRollback(async () => {
    const [course, other] = [await createCourse(), await createCourse()]
    const mine = await createEssential(course, { name: "La  Mitose" })
    await createEssential(other, { name: "Ailleurs" })
    const key = essentialKey(course.id, "la mitose")

    expect(await repository.existingKeys({ courseIds: [course.id] })).toEqual(new Set([key]))
    expect([...(await repository.existingKeys())]).toEqual(expect.arrayContaining([key, essentialKey(other.id, "ailleurs")]))
    expect(await repository.idsByName({ courseId: course.id })).toEqual(new Map([["la mitose", mine.id]]))
    expect(await repository.names({ courseId: course.id })).toEqual([mine.name])
    expect(await repository.nextPosition({ courseId: course.id })).toBe(2)
    expect(await repository.nextPosition({ courseId: (await createCourse()).id })).toBe(1)
    expect(await repository.takenSlugs()).toContain(mine.slug)
  }),
)

test(
  "draftSlugs liste les fiches brouillons du cours, dans son ordre",
  inRollback(async () => {
    const course = await createCourse()
    const second = await createEssential(course, { name: "Seconde", status: "draft", position: 2 })
    const first = await createEssential(course, { name: "Première", status: "draft", position: 1 })
    await createEssential(course, { status: "published" })
    await createEssential(course, { status: "archived" })
    await createEssential(await createCourse(), { status: "draft" })

    expect(await repository.draftSlugs({ courseId: course.id })).toEqual([first.slug, second.slug])
  }),
)

test(
  "sheetOf relit la fiche importée ; correctText écrit le nom et la fiche, garde le slug et le statut",
  inRollback(async () => {
    const sheet = { remember: "Retiens.", practice: { kept: true } }
    const { id, slug } = await createEssential(await createCourse(), { name: "Thalès", sheet })

    expect(await repository.sheetOf({ id })).toEqual(sheet)
    await repository.correctText({ id, name: "Thalès corrigé", sheet: { remember: "Retiens bien." }, at })

    expect(await row("essentials", id)).toMatchObject({
      name: "Thalès corrigé",
      sheet: { remember: "Retiens bien." },
      status: "published",
      slug,
      updated_at: at,
    })
    expect(await repository.sheetOf({ id: 0 })).toEqual({})
  }),
)

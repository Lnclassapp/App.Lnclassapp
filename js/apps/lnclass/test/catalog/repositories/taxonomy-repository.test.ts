import { databaseTransaction } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { MaterialInput } from "@lnclass/domain/catalog/dtos/material-input"
import { Level } from "@lnclass/domain/catalog/entities/level"
import { Material } from "@lnclass/domain/catalog/entities/material"
import { Series } from "@lnclass/domain/catalog/entities/series"
import { ManageTaxonomyPolicy } from "@lnclass/domain/catalog/policies/manage-taxonomy-policy"
import { CreateMaterial } from "@lnclass/domain/catalog/use-cases/create-material"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import type { Result } from "@lnclass/domain/shared/result"
import { expect, test } from "vitest"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import {
  at,
  createClassroom,
  createCourse,
  createLevel,
  createMaterial,
  createSeries,
  createTeacher,
  defined,
  isThere,
  linkLevelSeries,
  rows,
  seedReferential,
  testDatabase,
} from "./support.ts"

testDatabase()
const repository = new TaxonomyRepository()

const level = (given: Partial<ConstructorParameters<typeof Level>[0]> = {}) =>
  new Level({ name: "Tle", position: 7, cycle: "second", ...given })
const material = (given: Partial<ConstructorParameters<typeof Material>[0]> = {}) =>
  new Material({ name: "SVT", shortname: "SVT", category: "science", ...given })
const value = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.code)
  return result.value
}
const taken = (field: string) => ({ ok: false, code: "conflict", errors: { [field]: ["taken"] } })
const refusal = (code: string) => ({ ok: false, code: "conflict", errors: { base: [code] } })

// ADR-0090 §4.2 : une matière du programme créée par l'équipe prend son rang ; une autre n'en a pas.
test(
  "« Mathématiques » créée par CreateMaterial prend le rang 1 ; hors programme, aucun rang",
  inRollback(async () => {
    const admin = await create("users", { role: "team", team_role: "admin" })
    const actor = new Actor({ userId: admin.id, role: "team", teamRole: "admin" })
    const useCase = new CreateMaterial({
      taxonomy: repository,
      auditLog: new AuditLogRepository(),
      policy: new ManageTaxonomyPolicy(),
      transaction: databaseTransaction,
      clock: { now: () => at },
    })
    for (const [name, shortname] of [
      ["Mathématiques", "Maths"],
      ["Anglais", "Ang"],
    ] as const)
      expect((await useCase.call({ actor, dto: new MaterialInput({ name, shortname, category: "science" }) })).ok).toBe(true)

    expect((await rows("materials")).map(({ slug, position }) => [slug, position])).toEqual([
      ["mathematiques", 1],
      ["anglais", null],
    ])
  }),
)

test(
  "liste niveaux par position, séries et matières par nom, en entités",
  inRollback(async () => {
    await seedReferential()
    const [series, materials] = [await repository.series(), await repository.materials()]

    expect((await repository.levels()).map(({ name }) => name)).toEqual(["6ème", "5ème", "4ème", "3ème", "2nde", "1ère", "Tle"])
    expect(series.map(({ name }) => name)).toEqual(["A", "A1", "A2", "C", "D"])
    expect(series[0]).toBeInstanceOf(Series)
    expect([materials[0]?.name, materials[0]?.category]).toEqual(["Français", "literature"])
  }),
)

test(
  "retrouve chaque élément par son slug, null sinon",
  inRollback(async () => {
    await seedReferential()

    expect(await repository.findLevel({ slug: "1ere" })).toMatchObject({ name: "1ère", cycle: "second" })
    expect((await repository.findSeries({ slug: "a1" }))?.name).toBe("A1")
    expect((await repository.findMaterial({ slug: "physique-chimie" }))?.name).toBe("Physique-Chimie")
    const unknown = { slug: "inconnu" }
    expect([await repository.findLevel(unknown), await repository.findSeries(unknown), await repository.findMaterial(unknown)]).toEqual([
      null,
      null,
      null,
    ])
  }),
)

test(
  "crée un niveau avec son slug figé, puis le renomme sans changer le slug",
  inRollback(async () => {
    const { id, slug } = value(await repository.createLevel({ level: level() }))
    expect(slug).toBe("tle")
    const updated = value(await repository.updateLevel({ level: level({ id, slug, name: "Terminale" }) }))

    expect([updated.name, updated.slug]).toEqual(["Terminale", "tle"])
  }),
)

test(
  "un niveau en conflit nomme le champ pris",
  inRollback(async () => {
    await repository.createLevel({ level: level() })

    expect(await repository.createLevel({ level: level({ position: 8 }) })).toEqual(taken("name"))
    expect(await repository.createLevel({ level: level({ name: "Terminale" }) })).toEqual(taken("position"))
  }),
)

test(
  "crée, renomme et refuse une série en doublon",
  inRollback(async () => {
    const { id, slug } = value(await repository.createSeries({ series: new Series({ name: "D" }) }))
    const updated = value(await repository.updateSeries({ series: new Series({ id, slug, name: "D1" }) }))

    expect([updated.name, updated.slug]).toEqual(["D1", "d"])
    expect(await repository.createSeries({ series: new Series({ name: "D1" }) })).toEqual(taken("name"))
  }),
)

test(
  "crée, modifie et refuse une matière en doublon de nom ou d'abrégé",
  inRollback(async () => {
    const { id, slug } = value(await repository.createMaterial({ material: material() }))

    expect(value(await repository.updateMaterial({ material: material({ id, slug, category: "other" }) })).category).toBe("other")
    expect(await repository.createMaterial({ material: material({ shortname: "Bio" }) })).toEqual(taken("name"))
    expect(await repository.createMaterial({ material: material({ name: "Biologie" }) })).toEqual(taken("shortname"))
  }),
)

test(
  "supprime un élément libre, refuse un élément utilisé",
  inRollback(async () => {
    const free = { level: await createLevel(), series: await createSeries(), material: await createMaterial() }
    const used = { level: await createLevel(), series: await createSeries(), material: await createMaterial() }
    await createCourse(used)
    const results = async ({ level, series, material }: typeof free) => [
      await repository.deleteLevel(level),
      await repository.deleteSeries(series),
      await repository.deleteMaterial(material),
    ]

    expect((await results(free)).map(({ ok }) => ok)).toEqual([true, true, true])
    expect(await isThere("levels", free.level.id)).toBe(false)
    expect(await results(used)).toEqual([refusal("referenced"), refusal("referenced"), refusal("referenced")])
  }),
)

test(
  "un niveau ou une série liés, une classe ou un enseignant les retiennent aussi",
  inRollback(async () => {
    const pair = await linkLevelSeries(await createLevel(), await createSeries())
    const classroom = await createClassroom()
    const taught = await createMaterial()
    await createTeacher(await create("schools"), { materials: [taught] })

    for (const result of [
      await repository.deleteLevel({ id: pair.level_id }),
      await repository.deleteSeries({ id: pair.series_id }),
      await repository.deleteLevel({ id: classroom.level_id }),
      await repository.deleteMaterial({ id: taught.id }),
    ])
      expect(result).toEqual(refusal("referenced"))
  }),
)

test(
  "ADR-0103 §4.5 : la seconde matière d'un enseignant la retient aussi",
  inRollback(async () => {
    const second = await createMaterial()
    await createTeacher(await create("schools"), { materials: [await createMaterial(), second] })

    expect(await repository.deleteMaterial({ id: second.id })).toEqual(refusal("referenced"))
    expect(await isThere("materials", second.id)).toBe(true)
  }),
)

test(
  "lie une série à un niveau une seule fois, et délie un couple inutilisé",
  inRollback(async () => {
    const pair = { levelId: (await createLevel()).id, seriesId: (await createSeries()).id }

    expect((await repository.link({ ...pair, at })).ok).toBe(true)
    expect(await repository.link({ ...pair, at })).toEqual(refusal("already_linked"))
    expect((await repository.unlink(pair)).ok).toBe(true)
    expect(await rows("level_series")).toEqual([])
  }),
)

test(
  "refuse de délier un couple porté par une classe ou un cours",
  inRollback(async () => {
    for (const use of [
      (level: { id: number }, series: { id: number }) => createClassroom({ level_id: level.id, series_id: series.id }),
      (level: { id: number }, series: { id: number }) => createCourse({ level, series }),
    ]) {
      const [level, series] = [await createLevel(), await createSeries()]
      const { id } = await linkLevelSeries(level, series)
      await use(level, series)

      expect(await repository.unlink({ levelId: level.id, seriesId: series.id })).toEqual(refusal("referenced"))
      expect(await isThere("level_series", id)).toBe(true)
    }
  }),
)

test(
  "construit l'index en mémoire du référentiel",
  inRollback(async () => {
    const { levels, series } = await seedReferential()
    const lookup = await repository.lookup()

    expect(lookup.resolveMaterial("Physique Chimie")?.slug).toBe("physique-chimie")
    expect(lookup.isPair(defined(levels.get("tle")).id, defined(series.get("d")).id)).toBe(true)
    expect(lookup.seriesFor(defined(levels.get("2nde")).id).map(({ slug }) => slug)).toEqual(["a", "c"])
  }),
)

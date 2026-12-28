import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import { afterAll, beforeAll, expect, it } from "vitest"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { type ClassroomRow, classroomRow } from "./support.ts"

const YEAR = "2026-2027"
const MINUTE = 60_000
const repository = new ClassroomRepository()
const ascending = (ids: number[]): number[] => ids.toSorted((a, b) => a - b)

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

type World = {
  drena: { id: number; public_id: string }
  school: { id: number; public_id: string }
  launch: Date
  classroom: (attributes?: Partial<ClassroomRow>) => Promise<ClassroomRow>
  count: (filters?: Record<string, string>, schoolYear?: string | null) => Promise<number>
  batch: (filters?: Record<string, string>, schoolYear?: string | null) => ReturnType<ClassroomRepository["linkRegenerationBatch"]>
}

const scenario = (run: (world: World) => Promise<void>) =>
  inRollback(async () => {
    const drena = await create("drenas", { name: "Abidjan 1" })
    const school = await create("schools", { drena_id: drena.id, name: "Lycée Moderne de Cocody" })
    const launch = new Date()
    const createdBefore = new Date(launch.getTime() + MINUTE)
    await run({
      drena,
      school,
      launch,
      classroom: (attributes = {}) => create("classrooms", { school_id: school.id, school_year: YEAR, created_at: launch, ...attributes }),
      count: (filters = {}, schoolYear = YEAR) =>
        repository.countForLinkRegeneration({ selection: SchoolSelection.from(filters), schoolYear, createdBefore }),
      batch: (filters = {}, schoolYear = YEAR) =>
        repository.linkRegenerationBatch({ selection: SchoolSelection.from(filters), schoolYear, createdBefore, afterId: 0, limit: 10 }),
    })
  })

it(
  "les classes actives des établissements choisis, de l'année ou de toutes les années",
  scenario(async ({ drena, school, classroom, count, batch }) => {
    const kept = await classroom({ name: "6e 1" })
    await classroom({ name: "6e 2", status: "archived", archived_at: new Date() })
    const old = await classroom({ name: "6e 3", school_year: "2025-2026" })
    const other = await create("schools", { drena_id: (await create("drenas", { name: "Bouaké" })).id })
    const elsewhere = await classroom({ school_id: other.id, name: "6e 1" })

    const inDrena = { drena: drena.public_id }
    expect((await batch(inDrena)).map((item) => item.id)).toEqual([kept.id])
    expect((await batch(inDrena, null)).map((item) => item.id)).toEqual(ascending([kept.id, old.id]))
    expect([await count({}, null), await count(), await count({ school: school.public_id })]).toEqual([3, 2, 1])
    expect((await batch({ school: other.public_id })).map((item) => item.id)).toEqual([elsewhere.id])
  }),
)

it(
  "les établissements de la sélection sont ceux de la liste ; un filtre hors liste est ignoré",
  scenario(async ({ drena, classroom, count }) => {
    await classroom()
    await classroom({ school_id: (await create("schools", { drena_id: drena.id, name: "Collège brouillon", status: "draft" })).id })
    expect(await count({ status: "draft" })).toBe(1)
    expect(await count({ search: "cocody" })).toBe(1)
    expect(await count({ search: "LYCEE moderne" })).toBe(1)
    expect(await count({ search: "100%" })).toBe(0)
    expect(await count({ drena: drena.public_id })).toBe(2)
    expect(await count({ status: "inconnu" })).toBe(2)
  }),
)

it(
  "un candidat porte « établissement · classe », jamais son jeton",
  scenario(async ({ school, classroom, batch }) => {
    const record = await classroom({ name: "Tle D 1" })
    const candidates = await batch()
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({
      id: record.id,
      publicId: record.public_id,
      label: "Lycée Moderne de Cocody · Tle D 1",
      schoolId: school.id,
      rotatedAt: null,
    })
    expect(JSON.stringify(candidates)).not.toContain(record.link_token)
  }),
)

it(
  "une classe créée après le lancement n'en fait pas partie",
  scenario(async ({ launch, classroom, batch }) => {
    const { id } = await classroom()
    await classroom({ created_at: new Date(launch.getTime() + 2 * MINUTE) })
    expect((await batch()).map((item) => item.id)).toEqual([id])
  }),
)

it(
  "rotateLinkTokens tire des jetons neufs et distincts, datés, et les anciens liens meurent",
  scenario(async ({ launch, classroom }) => {
    const records = [await classroom(), await classroom(), await classroom()]
    const ids = records.map((record) => record.id)
    expect(ascending(await repository.rotateLinkTokens({ ids, at: launch, unchangedSince: launch }))).toEqual(ascending(ids))
    const fresh = await Promise.all(ids.map(classroomRow))
    expect(new Set([...fresh, ...records].map((row) => row.link_token)).size).toBe(6)
    for (const row of fresh) {
      expect(row.link_token).toMatch(/^[0-9a-f]{12}$/)
      expect(row.link_token_rotated_at).toEqual(launch)
    }
    for (const { link_token: token } of records) expect(await repository.lockByLinkToken({ token })).toBeNull()
  }),
)

it(
  "RM-20 : un lien changé depuis le lancement ne rechange pas, ni celui d'une classe archivée",
  scenario(async ({ launch, classroom }) => {
    const changed = await classroom()
    const archived = await classroom({ status: "archived", archived_at: new Date() })
    const token = await repository.rotateLinkToken({ id: changed.id })
    const written = await repository.rotateLinkTokens({
      ids: [changed.id, archived.id],
      at: new Date(launch.getTime() + MINUTE),
      unchangedSince: new Date(launch.getTime() - 1000),
    })
    expect(written).toEqual([])
    expect((await classroomRow(changed.id)).link_token).toBe(token)
    expect((await classroomRow(archived.id)).link_token).toBe(archived.link_token)
  }),
)

it(
  "le geste un par un date le changement",
  scenario(async ({ classroom }) => {
    const { id } = await classroom()
    const before = Date.now()
    await repository.rotateLinkToken({ id })
    expect((await classroomRow(id)).link_token_rotated_at?.getTime()).toBeGreaterThanOrEqual(before)
  }),
)

it(
  "une liste vide n'écrit rien",
  scenario(async ({ launch }) => {
    expect(await repository.rotateLinkTokens({ ids: [], at: launch, unchangedSince: launch })).toEqual([])
  }),
)

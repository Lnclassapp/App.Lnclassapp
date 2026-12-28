import { databaseTransaction, db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import { RegenerationCandidate } from "@lnclass/domain/school/entities/regeneration-candidate"
import { expect, it } from "vitest"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { AT, after, DAY, MINUTE, withDatabase } from "../../identity/repositories/support.ts"

const repository = new SchoolRepository()
const LAUNCH = AT
const BEFORE = after(MINUTE)
const select = (filters: Record<string, string> = {}) => SchoolSelection.from(filters)
const count = (selection: SchoolSelection) => repository.countForCodeRegeneration({ selection, createdBefore: BEFORE })
const batch = (selection = select(), afterId = 0, limit = 10) =>
  repository.codeRegenerationBatch({ selection, createdBefore: BEFORE, afterId, limit })
const replace = (rows: { id: number; schoolCode: string }[], at = LAUNCH) =>
  repository.replaceSchoolCodes({ rows, at, unchangedSince: LAUNCH })
const codes = async () => new Map((await db().selectFrom("schools").selectAll().execute()).map((row) => [row.id, row]))
const school = (attributes: Parameters<typeof create<"schools">>[1] = {}) =>
  create("schools", { created_at: AT, school_type: "public", cycle: "both", ...attributes })

withDatabase()

it(
  "ADR-0096 §4.5 : la sélection est celle de la liste, filtre par filtre",
  inRollback(async () => {
    const [abidjan, bouake] = [await create("drenas"), await create("drenas")]
    const lycee = await school({ drena_id: abidjan.id, name: "Lycée Moderne de Cocody", sigle: "LMC" })
    await school({ drena_id: abidjan.id, name: "Collège Saint Paul", school_type: "private", cycle: "first" })
    await school({ drena_id: abidjan.id, name: "Lycée en brouillon 100%", status: "draft" })
    await school({ drena_id: bouake.id, name: "Lycée Moderne de Bouaké" })
    const expected: [Record<string, string>, number][] = [
      [{}, 4],
      [{ drena: abidjan.public_id }, 3],
      [{ school_type: "private" }, 1],
      [{ cycle: "first" }, 1],
      [{ status: "draft" }, 1],
      [{ search: "moderne" }, 2],
      [{ search: "MODERNE", drena: abidjan.public_id }, 1],
      [{ status: "unknown", cycle: "third", school_type: "autre" }, 4],
      [{ search: "bouaké" }, 1],
      [{ search: "lmc" }, 1],
      [{ search: "100%" }, 1],
      [{ search: "l_c" }, 0],
      [{ search: "inconnu" }, 0],
    ]
    for (const [filters, total] of expected) expect(await count(select(filters)), JSON.stringify(filters)).toBe(total)
    expect((await batch(select({ search: "cocody" }))).map((candidate) => candidate.id)).toEqual([lycee.id])
  }),
)

it(
  "un établissement donné est la sélection, sans les filtres",
  inRollback(async () => {
    const [lycee, other] = [await school(), await create("drenas")]
    await school()
    expect(await count(select({ school: lycee.public_id, drena: other.public_id }))).toBe(1)
    expect(await count(select({ school: "inconnu" }))).toBe(0)
  }),
)

it(
  "le lot va par id croissant après celui donné, avec ce qu'il faut à la tâche et rien de secret",
  inRollback(async () => {
    const first = await school({ name: "Lycée 0", school_code_rotated_at: after(-DAY) })
    const [second, third] = [await school(), await school()]
    const candidates = await batch(select(), 0, 2)
    expect(candidates.map((candidate) => candidate.id)).toEqual([first.id, second.id])
    expect((await batch(select(), second.id, 2)).map((candidate) => candidate.id)).toEqual([third.id])
    const facts = { id: first.id, publicId: first.public_id, label: "Lycée 0", schoolId: first.id, rotatedAt: after(-DAY) }
    expect(candidates[0]).toEqual(new RegenerationCandidate(facts))
    expect(JSON.stringify(candidates)).not.toContain(first.school_code)
  }),
)

it(
  "RM-14 : un établissement créé après le lancement n'en fait pas partie",
  inRollback(async () => {
    const { id } = await school()
    await school({ created_at: after(2 * MINUTE) })
    expect((await batch()).map((candidate) => candidate.id)).toEqual([id])
    expect(await count(select())).toBe(1)
  }),
)

it(
  "replaceSchoolCodes écrit les codes et leur date, et rend les id écrits",
  inRollback(async () => {
    const [a, b] = [await school(), await school()]
    const written = await replace([
      { id: a.id, schoolCode: "k7m4qz" },
      { id: b.id, schoolCode: "xyz789" },
    ])
    expect(written.sort((left, right) => left - right)).toEqual([a.id, b.id])
    const rows = await codes()
    expect(rows.get(a.id)).toMatchObject({ school_code: "k7m4qz", school_code_rotated_at: LAUNCH, updated_at: LAUNCH })
    expect(rows.get(b.id)).toMatchObject({ school_code: "xyz789", school_code_rotated_at: LAUNCH })
    expect(await replace([])).toEqual([])
  }),
)

it(
  "RM-10 : un code changé depuis le lancement n'est pas réécrit, un changement plus ancien l'est",
  inRollback(async () => {
    const changed = await school({ school_code: "abc234", school_code_rotated_at: LAUNCH })
    const older = await school({ school_code: "abc345", school_code_rotated_at: after(-DAY) })
    const rows = [
      { id: changed.id, schoolCode: "k7m4qz" },
      { id: older.id, schoolCode: "xyz789" },
    ]
    expect(await replace(rows, after(MINUTE))).toEqual([older.id])
    const written = await codes()
    expect([written.get(changed.id)?.school_code, written.get(older.id)?.school_code]).toEqual(["abc234", "xyz789"])
  }),
)

it(
  "RM-11 : un code déjà pris lève la violation d'unicité, que la transaction traduit en conflict",
  inRollback(async () => {
    await school({ school_code: "k7m4qz" })
    const other = await school({ school_code: "abc234" })
    const result = await databaseTransaction.attempt(() => replace([{ id: other.id, schoolCode: "k7m4qz" }]))
    expect(result).toMatchObject({ code: "conflict" })
    expect((await codes()).get(other.id)?.school_code).toBe("abc234")
  }),
)

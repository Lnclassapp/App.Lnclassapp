import { expect, test } from "vitest"
import { ReadCockpitPolicy } from "../../../src/analytics/policies/read-cockpit-policy.ts"
import type { UserUsageFilters, UserUsageReadPort, UserUsageRole } from "../../../src/analytics/ports/user-usage-read-port.ts"
import { ListUsers } from "../../../src/analytics/use-cases/list-users.ts"
import { teacher, team } from "../fakes.ts"

const TODAY = "2026-12-10"
const SCHOOL = { publicId: "SCH1", name: "Lycée A" }
const CLASS = { publicId: "CLS1", name: "3ème A" }

type Input = { total?: number; actor?: typeof team; role?: UserUsageRole; filters?: Partial<UserUsageFilters>; page?: number }
const run = async ({ total = 120, actor = team, role = "students", filters = {}, page = 1 }: Input = {}) => {
  const pages: Parameters<UserUsageReadPort["page"]>[0][] = []
  const users: ConstructorParameters<typeof ListUsers>[0]["users"] = {
    page: async (input) => {
      pages.push(input)
      return { rows: [], total }
    },
    schools: async () => [SCHOOL],
    classrooms: async ({ schoolPublicId }) => (schoolPublicId === "SCH1" ? [CLASS] : []),
    measuredSince: async () => "2026-12-08",
  }
  const none = { school: null, classroom: null, segment: null, app: null }
  const useCase = new ListUsers({ users, policy: new ReadCockpitPolicy() })
  return { pages, result: await useCase.call({ actor, role, filters: { ...none, ...filters }, page, today: TODAY }) }
}

test("hors équipe, refusé et rien n'est lu", async () => {
  const { pages, result } = await run({ actor: teacher })
  expect(result).toMatchObject({ ok: false, code: "forbidden" })
  expect(pages).toEqual([])
})

test("la page porte le total, les pages, les établissements et le début de la mesure", async () => {
  const { pages, result } = await run({ page: 2 })
  expect(result).toMatchObject({ value: { total: 120, pages: 3, page: 2, schools: [SCHOOL], measuredSince: "2026-12-08" } })
  expect(pages).toMatchObject([{ page: 2, per: 50, today: TODAY }])
})

test.each<[string, Input, { school: string | null; classroom: string | null }]>([
  ["établissement inconnu", { filters: { school: "NOPE" } }, { school: null, classroom: null }],
  ["classe inconnue", { filters: { school: "SCH1", classroom: "NOPE" } }, { school: "SCH1", classroom: null }],
  ["classe sans établissement", { filters: { classroom: "CLS1" } }, { school: null, classroom: null }],
  ["classe d'enseignants", { role: "teachers", filters: { school: "SCH1", classroom: "CLS1" } }, { school: "SCH1", classroom: null }],
  ["classe connue", { filters: { school: "SCH1", classroom: "CLS1" } }, { school: "SCH1", classroom: "CLS1" }],
])("filtre : %s", async (_title, input, filters) => {
  const { pages, result } = await run(input)
  expect(result).toMatchObject({ value: { filters } })
  expect(pages).toMatchObject([{ filters }])
})

test("les classes d'un établissement connu sont proposées", async () => {
  expect((await run({ filters: { school: "SCH1" } })).result).toMatchObject({ value: { classrooms: [CLASS] } })
})

test("une page au-delà de la fin retombe sur la dernière", async () => {
  const { pages, result } = await run({ page: 9 })
  expect(result).toMatchObject({ value: { page: 3 } })
  expect(pages.map(({ page }) => page)).toEqual([9, 3])
})

test("personne : une page vide", async () => {
  expect((await run({ total: 0 })).result).toMatchObject({ value: { pages: 1, page: 1 } })
})

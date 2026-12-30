import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { TextSearch } from "#server/infrastructure/shared/text-search.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

describe("TextSearch", () => {
  const names = async (term: string | null, columns = ["schools.name"]): Promise<string[]> => {
    const rows = await TextSearch.apply(db().selectFrom("schools").select("schools.name").orderBy("name"), term, { columns }).execute()
    return rows.map(({ name }) => name)
  }
  const withSchools = (check: () => Promise<void>) =>
    inRollback(async () => {
      const schools = [
        ["Lycée Émile Zola", "LEZ"],
        ["Collège Saint-Viateur", "CSV"],
        ["École 100%", null],
        ["Lycée A_B", null],
        ["Lycée AxB", null],
        ["Cellule-œuf", null],
        ["Cœur vaillant", null],
      ] as const
      for (const [name, sigle] of schools) await create("schools", { name, sigle })
      await check()
    })

  test.each([
    ["EMILE", ["Lycée Émile Zola"]],
    ["émile zo", ["Lycée Émile Zola"]],
    ["ecole", ["École 100%"]],
    ["oeuf", ["Cellule-œuf"]],
    ["œuf", ["Cellule-œuf"]],
    ["ŒUF", ["Cellule-œuf"]],
    ["coeur", ["Cœur vaillant"]],
    ["a_b", ["Lycée A_B"]],
    ["0%", ["École 100%"]],
  ])("« %s » : sans casse ni accents, « œ » déplié, jokers de LIKE pris tels quels", (term, expected) =>
    withSchools(async () => expect(await names(term)).toEqual(expected))(),
  )

  test(
    "plusieurs colonnes sont cherchées ensemble",
    withSchools(async () => {
      expect(await names("csv")).toEqual([])
      expect(await names("csv", ["schools.name", "schools.sigle"])).toEqual(["Collège Saint-Viateur"])
    }),
  )

  test(
    "un terme vide rend la même requête",
    withSchools(async () => {
      const scope = db().selectFrom("schools").selectAll()
      expect(TextSearch.apply(scope, "   ", { columns: ["schools.name"] })).toBe(scope)
      expect(TextSearch.apply(scope, null, { columns: ["schools.name"] })).toBe(scope)
    }),
  )

  test("normalize resserre les espaces, met en minuscules et retire les accents", () => {
    expect(TextSearch.normalize("  Lycée   ÉMILE ")).toBe("lycee emile")
    expect(TextSearch.normalize(null)).toBe("")
  })
})

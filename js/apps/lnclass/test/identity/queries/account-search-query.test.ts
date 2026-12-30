import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { AccountSearchQuery } from "#server/infrastructure/identity/queries/account-search-query.ts"
import { classroom, countQueries, person, pupilOf, school, student, teach, teacher, withDatabase } from "./support.ts"

withDatabase()
type Page = Parameters<AccountSearchQuery["call"]>[0]["page"]
const search = (term: string | null, page: Page = 1) => new AccountSearchQuery().call({ term, page })
const names = async (term: string) => (await search(term)).rows.map(({ displayName }) => displayName)

async function seed() {
  const lycee = await school("Lycée Classique d'Abidjan")
  const room = await classroom({ school: lycee, name: "Tle D 1" })
  const aya = await pupilOf(room, { first_name: "Aya", last_name: "Kouassi", contact: "0102030445" })
  const yao = await teacher({ school: lycee, first_name: "Yao", last_name: "Kouadio", contact: "0599999999" })
  await teach(yao, room, await classroom({ school: lycee }), await classroom({ school: lycee, school_year: "2020-2021" }))
  return { room, aya, yao }
}

describe("AccountSearchQuery", () => {
  it(
    "un nom, sans casse ni accent : élèves et enseignants, triés, avec rôle, établissement et classe",
    inRollback(async () => {
      const { aya, yao } = await seed()
      await student({ first_name: "Éric", last_name: "Kouamé", contact: "0788888888" })

      const { rows, ...page } = await search(" KOUA ")

      expect(page).toEqual({ totalCount: 3, page: 1, pages: 1, term: "KOUA", tooShort: false })
      expect(rows[0]).toStrictEqual({
        publicId: yao.public_id,
        displayName: "Yao Kouadio",
        role: "teacher",
        schoolName: "Lycée Classique d'Abidjan",
        classroomName: null,
        classroomsCount: 2,
        contact: "05 •• •• •• 99",
      })
      expect(rows[1]).toMatchObject({ displayName: "Éric Kouamé", schoolName: null, classroomName: null, classroomsCount: null })
      expect(rows[2]).toStrictEqual({
        publicId: aya.public_id,
        displayName: "Aya Kouassi",
        role: "student",
        schoolName: "Lycée Classique d'Abidjan",
        classroomName: "Tle D 1",
        classroomsCount: null,
        contact: "01 •• •• •• 45",
      })
    }),
  )

  it(
    "le prénom, le nom complet dans les deux ordres et un terme sans accents trouvent",
    inRollback(async () => {
      await seed()
      await student({ first_name: "Aïcha", last_name: "Traoré" })
      for (const term of ["aya", "aya kouassi", "Kouassi  Aya"]) expect(await names(term), term).toEqual(["Aya Kouassi"])
      expect(await names("aicha traore")).toEqual(["Aïcha Traoré"])
    }),
  )

  it(
    "quatre chiffres du numéro trouvent le compte ; le numéro reste masqué",
    inRollback(async () => {
      const { aya } = await seed()
      expect((await search("03 04")).rows).toMatchObject([{ publicId: aya.public_id, contact: "01 •• •• •• 45" }])
    }),
  )

  it(
    "équipe, direction et comptes anonymisés ne se trouvent jamais",
    inRollback(async () => {
      await person("team", { first_name: "Awa", last_name: "Kouakou" })
      await person("school_admin", { first_name: "Koffi", last_name: "Kouakou" })
      await student({ first_name: "Ange", last_name: "Kouakou", anonymized_at: new Date() })
      expect(await names("kouakou")).toEqual([])
    }),
  )

  it.each([
    ["a", true],
    [" a ", true],
    ["", false],
    [null, false],
    ["123", true],
  ])("trop court (%j) : aucune requête, tooShort %s", async (term, tooShort) => {
    let result: Awaited<ReturnType<typeof search>> | null = null
    const queries = await countQueries(async () => {
      result = await search(term)
    })
    expect(queries).toBe(0)
    expect(result).toEqual({ rows: [], totalCount: 0, page: 1, pages: 1, term: (term ?? "").trim(), tooShort })
  })

  it(
    "les jokers de SQL sont cherchés tels quels",
    inRollback(async () => {
      await student({ first_name: "Moussa", last_name: "Diallo" })
      expect(await names("%%")).toEqual([])
      expect(await names("a_a")).toEqual([])
    }),
  )

  it(
    "20 par page, page ramenée dans les bornes, total donné",
    inRollback(async () => {
      for (let index = 0; index < 25; index++) {
        await student({ first_name: "Élève", last_name: `Zadi ${String(index).padStart(2, "0")}` })
      }
      const first = await search("zadi")
      const second = await search("zadi", "2")

      expect([first.rows.length, first.totalCount, first.page, first.pages]).toEqual([20, 25, 1, 2])
      expect([second.rows.length, second.page, second.rows[0]?.displayName]).toEqual([5, 2, "Élève Zadi 20"])
      expect((await search("zadi", "99")).page).toBe(2)
      expect((await search("zadi", "-1")).page).toBe(1)
      // page[]=2 dans l'adresse donne un tableau : page 1, jamais une erreur.
      expect((await search("zadi", ["2"])).page).toBe(1)
    }),
  )

  it(
    "quatre requêtes, quel que soit le nombre de résultats",
    inRollback(async () => {
      const { room } = await seed()
      expect(await countQueries(() => search("ko"))).toBe(4)
      for (let index = 0; index < 5; index++) {
        await pupilOf(room, { last_name: "Konan" })
        await teacher({ last_name: "Konaté" })
      }
      expect((await search("ko")).totalCount).toBe(12)
      expect(await countQueries(() => search("ko"))).toBe(4)
    }),
  )
})

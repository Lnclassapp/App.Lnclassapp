import { describe, expect, it } from "vitest"
import { SchoolSearchQuery } from "#server/infrastructure/school/queries/school-search-query.ts"
import { countQueries, database, drena, inRollback, school } from "./support.ts"

database()

const query = new SchoolSearchQuery()
const found = async (term: string) => (await query.call({ term }))?.rows.map(({ publicId }) => publicId)

async function setup() {
  const tiassale = await drena("Tiassalé")
  return { tiassale, notreDame: await school({ drena_id: tiassale.id, name: "Collège Notre-Dame de la Paix", sigle: "CNDP" }) }
}

describe("SchoolSearchQuery", () => {
  it(
    "accents, casse, ordre des mots, sigle, DRENA et initiales trouvent l'établissement, avec sa DRENA",
    inRollback(async () => {
      const { tiassale, notreDame } = await setup()
      for (const term of ["ND paix tiassale", "notre dame", "NOTRE-DAME", "paix collège", "cndp", "TIASSALÉ", "  notre   dame  "]) {
        expect(await found(term), term).toEqual([notreDame.public_id])
      }
      const row = { publicId: notreDame.public_id, name: "Collège Notre-Dame de la Paix" }
      expect((await query.call({ term: "notre dame" }))?.rows).toEqual([
        { ...row, drenaPublicId: tiassale.public_id, drenaName: "Tiassalé" },
      ])
    }),
  )

  it(
    "chaque mot doit se trouver ; les initiales ne valent que pour un mot court",
    inRollback(async () => {
      const { notreDame } = await setup()
      await school({ drena_id: (await drena("Dabou")).id, name: "Lycée de la Paix" })
      expect(await found("paix tiassale")).toEqual([notreDame.public_id])
      expect(await found("cndd")).toEqual([notreDame.public_id])
      expect(await found("paix korhogo")).toEqual([])
      expect(await found("cnddlp")).toEqual([])
    }),
  )

  it(
    "jamais un établissement inactif ni en brouillon",
    inRollback(async () => {
      const { tiassale } = await setup()
      const closed = await school({ drena_id: tiassale.id, name: "Lycée Fermé", status: "inactive" })
      await school({ drena_id: tiassale.id, name: "Lycée Fermé Bis", status: "draft" })
      expect(await found("fermé")).toEqual([])
      expect(await query.find({ publicId: closed.public_id })).toBeNull()
    }),
  )

  it(
    "20 résultats au plus et l'indication d'une suite ; le nom qui commence par le mot d'abord",
    inRollback(async () => {
      const { id: drena_id } = await drena("Bouaké 1")
      for (let index = 0; index < 25; index++) await school({ drena_id, name: `Collège du Lycée ${String(index).padStart(2, "0")}` })
      const lycee = await school({ drena_id, name: "Lycée Moderne" })
      const result = await query.call({ term: "lycee" })
      expect([result?.rows.length, result?.more, result?.rows[0]?.publicId]).toEqual([20, true, lycee.public_id])
      const exact = await query.call({ term: "lycee moderne" })
      expect([exact?.rows.map(({ publicId }) => publicId), exact?.more]).toEqual([[lycee.public_id], false])
    }),
  )

  it(
    "une saisie trop courte ne fait aucune requête ; une saisie démesurée est coupée sans erreur",
    inRollback(async () => {
      for (const term of ["a", "   ", null]) {
        expect(await countQueries(async () => expect(await query.call({ term })).toBeNull())).toBe(0)
      }
      expect(await found("x".repeat(500))).toEqual([])
      expect(SchoolSearchQuery.words("x".repeat(500))).toEqual(["x".repeat(80)])
      expect(SchoolSearchQuery.words("ab cd ef gh ij kl mn")).toEqual(["ab", "cd", "ef", "gh", "ij", "kl"])
      expect(await query.call({ term: "ab cd ef gh ij kl mn" })).toEqual({ rows: [], more: false })
    }),
  )

  it(
    "les jokers de LIKE tapés ne trouvent pas tout",
    inRollback(async () => {
      await setup()
      expect(await query.call({ term: "%%" })).toBeNull()
      expect(await found("100%")).toEqual([])
    }),
  )

  it(
    "find : l'établissement actif et sa DRENA, null pour un identifiant inconnu ou vide",
    inRollback(async () => {
      const { notreDame } = await setup()
      expect((await query.find({ publicId: notreDame.public_id }))?.drenaName).toBe("Tiassalé")
      expect([await query.find({ publicId: "inconnu" }), await query.find({ publicId: null })]).toEqual([null, null])
    }),
  )
})

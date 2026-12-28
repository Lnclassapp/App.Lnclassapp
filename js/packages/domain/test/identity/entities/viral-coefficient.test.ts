import { expect, test } from "vitest"
import { ViralCoefficient } from "../../../src/identity/entities/viral-coefficient.ts"

const viral = (cohortSize: number, shares: number, referees: number) => new ViralCoefficient({ cohortSize, shares, referees })

// CP-17 (ADR-0063) : k = i × c, pour une cohorte d'enseignants.
test.each([
  ["k est le produit des invitations par enseignant et de la conversion", viral(10, 80, 20), 8, 0.25, 2],
  ["un partage qui amène plusieurs collègues : conversion au-dessus de 100 %", viral(1, 1, 3), 1, 3, 3],
  ["sans cohorte : ni i ni k", viral(0, 0, 0), null, null, null],
  ["sans partage : pas de conversion, mais k compte les filleuls", viral(4, 0, 2), 0, null, 0.5],
])("%s", (_, { invitationsPerUser, conversionRate, k }, i, c, expected) => {
  expect([invitationsPerUser, conversionRate, k]).toEqual([i, c, expected])
})

test("la cible : 0,75 l'atteint, 0,5 non", () => {
  expect([viral(4, 12, 3), viral(4, 12, 2), viral(0, 0, 0)].map((each) => each.isOnTarget)).toEqual([true, false, false])
})

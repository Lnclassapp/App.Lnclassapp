import { expect, test } from "vitest"
import { Origin } from "../../../src/analytics/entities/origin.ts"

test("une source connue est gardée, avec sa campagne et son visiteur", () => {
  const origin = { source: "whatsapp", campaign: "bac", visitorId: "v-1", seenAt: null }
  expect(Origin.resolve(origin)).toEqual(origin)
})

test("sans origine, ou hors de la liste fermée, c'est direct", () => {
  expect(Origin.resolve(null).source).toBe("direct")
  expect(Origin.resolve({ source: "evil", campaign: null }).source).toBe("direct")
})

import { expect, test } from "vitest"
import { Drena } from "../../../src/school/entities/drena.ts"

test("normalise les espaces du nom et le limite à 80 caractères", () => {
  const drena = new Drena({ name: "  Abidjan   1 " })
  expect(drena.isValid).toBe(true)
  expect(drena.name).toBe("Abidjan 1")
  drena.name = " Bouaké\u00a0 2 "
  expect(drena.name).toBe("Bouaké 2")
  expect(new Drena({ name: "é".repeat(80) }).isValid).toBe(true)
  expect(new Drena({ name: "a".repeat(81) }).errors.toRecord()).toEqual({ name: [{ code: "too_long", count: 80 }] })
  expect(new Drena({ name: null }).errors.toRecord()).toEqual({ name: ["blank"] })
})

test("la clé est le slug figé, sinon celui du nom", () => {
  expect(new Drena({ name: "Abidjan 1" }).key).toBe("drena-abidjan-1")
  expect(new Drena({ name: "Abidjan 1", slug: "drena-abidjan-un" }).key).toBe("drena-abidjan-un")
})

// Les quatre dernières lignes : sorties de String#parameterize.
test.each([
  ["Bouaké 1", "drena-bouake-1"],
  ["  San-Pédro ", "drena-san-pedro"],
  ["Grand Bassam", "drena-grand-bassam"],
  ["???", null],
  ["", null],
  [null, null],
  ["Œuvre d’Ægir_2 — Đô", "drena-oeuvre-d-aegir_2-do"],
  ["Ǎbǫ", "drena-bo"],
  ["e\u0301te\u0301", "drena-ete"],
  ["π", null],
])("le slug de %j est %j (ADR-0066)", (name, slug) => {
  expect(Drena.slugFor(name)).toBe(slug)
})

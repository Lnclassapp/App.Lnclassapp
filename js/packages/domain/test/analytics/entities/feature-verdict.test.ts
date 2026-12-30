import { expect, test } from "vitest"
import { FeatureVerdict } from "../../../src/analytics/entities/feature-verdict.ts"

const verdict = (overrides: { adoption?: number | null; retention?: number | null; base?: number | null } = {}) =>
  FeatureVerdict.call({ adoption: 40, retention: 30, base: 30, ...overrides })

test("les seuils et les verdicts sont fermés", () => {
  expect(FeatureVerdict).toMatchObject({ CORE_ADOPTION: 40, RETENTION_FLOOR: 30, MIN_BASE: 30 })
  expect(FeatureVerdict.ALL).toEqual(["core", "push", "improve", "too_early"])
})

test.each([
  ["Cœur : les deux bornes comprises", {}, "core"],
  ["Cœur : tout le monde", { adoption: 100, retention: 100 }, "core"],
  ["Pousser : peu utilisée mais gardée", { adoption: 39.9 }, "push"],
  ["Pousser : jamais utilisée", { adoption: 0 }, "push"],
  ["Améliorer : on n'y revient pas", { retention: 29.9 }, "improve"],
  ["Améliorer : même très adoptée", { adoption: 90, retention: 0 }, "improve"],
  ["Améliorer : même peu adoptée", { adoption: 5, retention: 10 }, "improve"],
  ["Trop tôt : moins de 30 utilisateurs", { base: 29 }, "too_early"],
  ["Trop tôt : personne", { base: 0, adoption: 0 }, "too_early"],
  ["Trop tôt : sans rétention S+4", { retention: null }, "too_early"],
  ["aucun verdict sans adoption", { adoption: null }, null],
  ["aucun verdict sans mesure", { adoption: null, retention: null, base: 0 }, null],
  ["aucun verdict sans base", { base: null }, null],
])("%s", (_title, overrides, expected) => {
  expect(verdict(overrides)).toBe(expected)
})

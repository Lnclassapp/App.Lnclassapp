import { expect, test } from "vitest"
import { Placement } from "../../../src/classroom/entities/placement.ts"
import { TaxonomyFixture } from "./taxonomy-fixture.ts"

const resolve = ({ levelSlug = "tle", seriesSlug = "d" as string | null, cycle = "both" } = {}) =>
  Placement.resolve({ school: { cycle }, levelSlug, seriesSlug, lookup: TaxonomyFixture.lookup() })

test("un couple ouvert donne le niveau et la série", () => {
  expect(resolve()).toMatchObject({
    ok: true,
    value: { level: { name: "Tle" }, series: { name: "D" }, ids: { levelId: 7, seriesId: 105 } },
  })
})

test("un niveau sans série se place sans série", () => {
  expect(resolve({ levelSlug: "6eme", seriesSlug: null })).toMatchObject({
    ok: true,
    value: { series: null, ids: { levelId: 1, seriesId: null } },
  })
})

test.each([
  [{ levelSlug: "cp" }, { level_slug: ["inclusion"] }],
  [{ cycle: "first" }, { level_slug: ["not_allowed"] }],
  [{ seriesSlug: "z" }, { series_slug: ["inclusion"] }],
  [{ seriesSlug: null }, { series_slug: ["blank"] }],
  [{ levelSlug: "6eme" }, { series_slug: ["not_allowed"] }],
])("%j est refusé et nomme son champ", (input, errors) => {
  expect(resolve(input)).toMatchObject({ ok: false, code: "invalid", errors })
})

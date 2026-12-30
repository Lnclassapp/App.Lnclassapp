import { expect, it } from "vitest"
import { PurgeStudyRoomResults } from "../../../src/classroom/use-cases/purge-study-room-results.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { unwrap } from "../fakes.ts"

it("supprime ce qui précède l'année scolaire en cours et rend les nombres supprimés", async () => {
  const cutoffs: Date[] = []
  const counts = { copies: 4, subjects: 3, answerKeys: 2, grades: 1 }
  const results = {
    async purgeBefore({ cutoff }: { cutoff: Date }) {
      cutoffs.push(cutoff)
      return counts
    },
  }
  const purge = (at: string) => new PurgeStudyRoomResults({ results, clock: fixedClock(new Date(at)) }).call()
  expect(unwrap(await purge("2027-08-31T23:59:59Z"))).toEqual(counts)
  await purge("2027-09-01T00:00:00Z")
  expect(cutoffs).toEqual([new Date("2026-09-01T00:00:00Z"), new Date("2027-09-01T00:00:00Z")])
})

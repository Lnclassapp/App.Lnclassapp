import { expect, test } from "vitest"
import { RecordPresencePolicy } from "../../../src/analytics/policies/record-presence-policy.ts"
import { RecordPresence } from "../../../src/analytics/use-cases/record-presence.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { student, teacher, team } from "../fakes.ts"

const NOW = new Date("2026-12-10T23:59:30Z")
const run = async (actor: Actor | null, added = true) => {
  const beats: unknown[] = []
  const presences = {
    addBeat: async (beat: unknown) => {
      beats.push(beat)
      return added
    },
  }
  return {
    beats,
    result: await new RecordPresence({ presences, policy: new RecordPresencePolicy(), clock: fixedClock(NOW) }).call({ actor }),
  }
}

test("le battement d'un élève s'écrit au jour UTC de l'instant", async () => {
  const { beats, result } = await run(student)
  expect(result).toEqual({ ok: true, value: true })
  expect(beats).toEqual([{ userId: 7, day: "2026-12-10", at: NOW }])
})

test("l'équipe et un visiteur sont refusés, rien n'est écrit", async () => {
  for (const actor of [team, null]) {
    const { beats, result } = await run(actor)
    expect(result).toMatchObject({ ok: false, code: "forbidden" })
    expect(beats).toEqual([])
  }
})

test("le succès dit si une minute a été ajoutée", async () => {
  expect((await run(teacher, false)).result).toEqual({ ok: true, value: false })
})

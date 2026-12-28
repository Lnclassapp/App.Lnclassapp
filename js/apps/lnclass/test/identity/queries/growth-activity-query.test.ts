import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { GrowthActivityQuery } from "#server/infrastructure/identity/queries/growth-activity-query.ts"
import { ago, classroom, DAY, exercise, MINUTE, pupilOf, session, student, withDatabase } from "./support.ts"

withDatabase()
const query = new GrowthActivityQuery()
const now = new Date("2026-11-20T12:00:00.000Z")
const period = { from: ago(now, 12 * DAY), to: now }

it(
  "deux rendus d'un même élève : un seul contact et une seule activation",
  inRollback(async () => {
    const pupil = await pupilOf(await classroom(), { created_at: ago(now, 10 * DAY) })
    await create("growth_visits", { source: "whatsapp", campaign: "bac", student_id: pupil.id, created_at: ago(now, 10 * DAY) })
    const done = ago(now, 9 * DAY)
    for (let index = 0; index < 2; index++) {
      await session(pupil, await exercise(), done, { score_percent: 0, completed_at: new Date(done.getTime() + 2 * MINUTE) })
    }
    const filters = { ...period, source: "whatsapp", campaign: "bac" }

    const { events, channels } = await query.call({ ...filters, now })

    expect(events).toEqual({
      signup: { kind: "signup", events: 1, learners: 1 },
      start: { kind: "start", events: 2, learners: 1 },
      complete: { kind: "complete", events: 2, learners: 1 },
    })
    expect(channels).toEqual([{ source: "whatsapp", visits: 1, signups: 1, activated: 1, eligible: 1 }])
    expect(await query.contacts({ ...filters, kind: "complete", afterId: 0 })).toEqual([
      { id: pupil.id, firstName: pupil.first_name, lastName: pupil.last_name, contact: pupil.contact },
    ])
    expect(await query.contacts({ ...filters, kind: "complete", afterId: pupil.id })).toEqual([])
    expect((await query.call({ ...filters, source: "facebook", now })).channels).toEqual([])
  }),
)

it(
  "sans visite, la source est « unknown » ; moins de sept jours de recul : pas éligible ; un compte supprimé ne compte pas",
  inRollback(async () => {
    const recent = await student({ created_at: ago(now, 6 * DAY) })
    await student({ created_at: ago(now, 6 * DAY), anonymized_at: now })
    const all = { ...period, source: "all", campaign: "" }

    expect(await query.call({ ...all, now })).toEqual({
      events: { signup: { kind: "signup", events: 1, learners: 1 } },
      channels: [{ source: "unknown", visits: 0, signups: 1, activated: 0, eligible: 0 }],
    })
    expect((await query.contacts({ ...all, source: "unknown", kind: "signup", afterId: 0 })).map(({ id }) => id)).toEqual([recent.id])
  }),
)

it(
  "les contacts viennent par 25, plus un qui annonce la suite",
  inRollback(async () => {
    for (let index = 0; index < 27; index++) await student({ created_at: ago(now, DAY) })
    const page = await query.contacts({ ...period, source: "all", campaign: "", kind: "signup", afterId: 0 })

    expect(page).toHaveLength(26)
    expect(page.map(({ id }) => id)).toEqual(page.map(({ id }) => id).sort((a, b) => a - b))
  }),
)

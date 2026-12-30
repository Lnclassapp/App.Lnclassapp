import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { ReferralRepository } from "#server/infrastructure/identity/repositories/referral-repository.ts"
import { AT, person, teacher, withDatabase } from "./support.ts"

const repository = new ReferralRepository()
const tokenOf = async (user: { id: number }) => (await repository.referralTokenFor({ userId: user.id })) ?? ""

withDatabase()

it(
  "findReferrer : le parrain d'un jeton, son établissement principal et s'il est actif ; un jeton inconnu n'est personne",
  inRollback(async () => {
    const school = await create("schools")
    const [user, closed, pending] = [
      await teacher({ school }),
      await teacher({ school: await create("schools", { status: "inactive" }) }),
      await teacher({ school: null }),
    ]
    expect(await repository.findReferrer({ token: await tokenOf(user) })).toEqual({
      userId: user.id,
      schoolId: school.id,
      schoolActive: true,
    })
    expect((await repository.findReferrer({ token: await tokenOf(closed) }))?.schoolActive).toBe(false)
    const alone = { userId: pending.id, schoolId: null, schoolActive: false }
    expect(await repository.findReferrer({ token: await tokenOf(pending) })).toEqual(alone)
    expect(await repository.findReferrer({ token: "ffffffffffff" })).toBeNull()
  }),
)

it(
  "un parrainage par filleul ; un second est un conflit qui laisse le premier",
  inRollback(async () => {
    const [referrer, second, referee] = [await teacher(), await teacher(), await teacher()]
    const schoolId = (await create("schools")).id
    const record = (referrerId: number, source: "link" | "sponsor") =>
      repository.recordReferral({ referrerId, refereeId: referee.id, schoolId, source, at: AT })
    expect((await record(referrer.id, "link")).ok).toBe(true)
    expect(await record(second.id, "sponsor")).toMatchObject({ code: "conflict", errors: {} })
    const rows = await db().selectFrom("referrals").select(["referrer_id", "source", "created_at"]).execute()
    expect(rows).toEqual([{ referrer_id: referrer.id, source: "link", created_at: AT }])
  }),
)

it(
  "m6 : le jeton de parrainage d'un enseignant, null sans profil",
  inRollback(async () => {
    expect(await tokenOf(await teacher())).toMatch(/^[0-9a-f]{12}$/)
    expect(await repository.referralTokenFor({ userId: (await person("teacher")).id })).toBeNull()
  }),
)

it(
  "recordShare garde le canal et l'heure, rien d'autre",
  inRollback(async () => {
    const user = await teacher()
    expect((await repository.recordShare({ userId: user.id, channel: "sms", at: AT })).ok).toBe(true)
    const rows = await db().selectFrom("referral_shares").select(["user_id", "channel", "created_at"]).execute()
    expect(rows).toEqual([{ user_id: user.id, channel: "sms", created_at: AT }])
  }),
)

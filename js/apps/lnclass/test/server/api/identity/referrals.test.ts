import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { describe, expect } from "vitest"
import type { ReferralModel } from "#contracts/identity/referrals.ts"
import shares from "#server/api/identity/referral-shares.routes.ts"
import referrals from "#server/api/identity/referrals.routes.ts"
import { databaseAt, teacherOf, test } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, events, expectRights, signInAs, testApp } from "../../../support/index.ts"

databaseAt("2026-12-01T10:00:00Z")
testApp([referrals, shares])

const PAGE = "/api/teachers/invite"
const SHARES = `${PAGE}/shares`
const share = (client: Client, channel: unknown) => client.post(SHARES, { channel })
const channels = () => db().selectFrom("referral_shares").orderBy("id").select(["user_id", "channel"]).execute()

async function world(status = "active") {
  const school = await create("schools", { name: "Lycée Classique d'Abidjan", status })
  const teacher = await teacherOf({ school })
  return { school, teacher, client: await clientFor(teacher) }
}

describe("GET /teachers/invite", () => {
  test("ME-26, ME-27 : le lien de l'établissement courant, puis celui de parrainage, sans code ni identité", async () => {
    const { school, teacher, client } = await world()
    const { invite_token } = await db()
      .selectFrom("teacher_schools")
      .where("teacher_id", "=", teacher.id)
      .select("invite_token")
      .executeTakeFirstOrThrow()
    const { referral_token } = await db()
      .selectFrom("teacher_profiles")
      .where("user_id", "=", teacher.id)
      .select("referral_token")
      .executeTakeFirstOrThrow()
    const { status, json, text } = await client.get<ReferralModel>(PAGE)
    expect(status).toBe(200)
    expect(invite_token).toMatch(/^[0-9a-f]{12}$/)
    expect(json.invite).toEqual({
      schoolName: "Lycée Classique d'Abidjan",
      schoolLink: `http://localhost/i/${invite_token}`,
      sponsorLink: `http://localhost/i/${referral_token}`,
      referredCount: 0,
    })
    for (const secret of [school.school_code, teacher.public_id, teacher.contact]) if (secret) expect(text).not.toContain(secret)
  })

  test("CP-06 : le compteur dit combien de collègues se sont inscrits grâce à lui", async () => {
    const { school, teacher, client } = await world()
    for (let index = 0; index < 2; index++)
      await create("referrals", { referrer_id: teacher.id, referee_id: (await teacherOf({ school })).id, source: "link" })
    expect((await client.get<ReferralModel>(PAGE)).json.invite?.referredCount).toBe(2)
  })

  test("CP-07 : établissement en brouillon, aucun lien ; les autres rôles refusés", async () => {
    const { client } = await world("draft")
    expect((await client.get(PAGE)).json).toEqual({ invite: null })
    await expectRights(`GET ${PAGE}`, { visitor: 401, student: 403, school_admin: 403, team: 403, teacher: 200 })
  })
})

describe("POST /teachers/invite/shares", () => {
  test("CP-04 : chaque canal est compté et répond 204, sans autre cookie ; un canal inconnu ou absent, 422", async () => {
    const { teacher, client } = await world()
    const names = ["whatsapp", "sms", "copy", "native"]
    for (const channel of names) {
      const { status, headers } = await share(client, channel)
      expect([status, headers.getSetCookie()]).toEqual([204, []])
    }
    for (const channel of ["email", null]) expect((await share(client, channel)).status).toBe(422)
    expect(await channels()).toEqual(names.map((channel) => ({ user_id: teacher.id, channel })))
    expect((await events("share_clicked")).map(({ properties }) => properties)).toEqual(names.map((channel) => ({ channel })))
  })

  test("CP-07, m6 : établissement en brouillon, enseignant en attente ou sans profil, élève, équipe : 403, rien n'est compté", async () => {
    const school = await create("schools")
    const bare = await create("users", { role: "teacher" })
    await create("teacher_schools", { teacher_id: bare.id, school_id: school.id, primary: true })
    const refused = [
      (await world("draft")).client,
      await signInAs("teacher", {}, { schoolId: null }),
      await clientFor(bare),
      await signInAs("student"),
      await signInAs("team"),
    ]
    for (const client of refused) expect((await share(client, "sms")).status).toBe(403)
    await expectRights(`POST ${SHARES}`, { visitor: 401 }, { body: { channel: "sms" } })
    expect(await channels()).toEqual([])
  })

  test("m6 : trente partages par heure et par enseignant", async () => {
    const { client } = await world()
    for (let count = 0; count < 30; count++) await share(client, "copy")
    expect((await share(client, "copy")).status).toBe(429)
    expect(await channels()).toHaveLength(30)
  })
})

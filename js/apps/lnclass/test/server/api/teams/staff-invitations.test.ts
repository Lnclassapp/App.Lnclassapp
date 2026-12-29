import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { StaffInvitationCreated } from "#contracts/teams/staff-invitations.ts"
import routes from "#server/api/teams/staff-invitations.routes.ts"
import { captureLogs } from "#server/http/log.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf, digest, expectSecret, invite, minutesFromNow, refused } from "../identity/support.ts"
import { direction, field, outsiders, seen, structure } from "./structure-support.ts"

withDatabase()
testApp(routes)

const path = ({ public_id }: { public_id: string }) => `/api/teams/schools/${public_id}/staff-invitations` as const
const UNKNOWN = path({ public_id: "inconnu" })
const input = (given: Record<string, string> = {}) => ({ contact: "07 99 00 00 09", position: "educator", ...given })
const kept = () => db().selectFrom("invitations").selectAll().orderBy("id").execute()

it(
  "DS-04 : seuls l'administration et le terrain invitent ; un membre refusé reçoit 403, établissement connu ou non",
  inRollback(async () => {
    const { school } = await structure()
    await expectRights(`GET ${path(school)}/new`, { ...outsiders, team: 200 })
    await expectRights(`POST ${path(school)}`, { ...outsiders, team: 200 }, { body: input() })
    await expectRights(`GET ${path(school)}/new`, { school_admin: 403 }, { options: { schoolId: school.id } })
    const content = await signInAs("team", { team_role: "content" })
    for (const target of [path(school), UNKNOWN]) {
      expect((await content.get(`${target}/new`)).status).toBe(403)
      expect((await content.post(target, input())).status).toBe(403)
    }
    expect(await kept()).toEqual([])
  }),
)

it(
  "la fenêtre nomme l'établissement ; inconnu : 404",
  inRollback(async () => {
    const { school } = await structure()
    const member = await field()
    expect(seen(await member.get(`${path(school)}/new`))).toEqual({
      status: 200,
      json: { schoolPublicId: school.public_id, schoolName: "Lycée Classique d'Abidjan", schoolType: "public" },
    })
    expect((await member.get(`${UNKNOWN}/new`)).status).toBe(404)
    expect((await member.post(UNKNOWN, input())).status).toBe(404)
    expect(await kept()).toEqual([])
  }),
)

it(
  "DS-01, ED-14 : l'invitation porte l'établissement et la fonction ; le lien n'est que dans cette réponse",
  inRollback(async () => {
    const { school } = await structure()
    const member = await field()
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    const reply = await member.post<StaffInvitationCreated & { flash: unknown }>(path(school), input()).finally(() => captureLogs(null))
    expect(reply.status).toBe(200)
    expectSecret(reply)
    const { flash, created } = reply.json
    expect(flash).toEqual({ kind: "notice", message: "Invitation créée" })
    expect(created).toEqual({ url: expect.any(String), contact: "07 99 00 00 09", schoolName: "Lycée Classique d'Abidjan" })
    const token = created.url.replace("http://localhost/invitations/", "")
    const [invitation, ...others] = await kept()
    expect(others).toEqual([])
    expect(invitation).toMatchObject({
      kind: "school_staff",
      contact: "0799000009",
      school_id: school.id,
      position: "educator",
      team_role: null,
      invited_by_id: member.user.id,
      token_digest: digest(token),
    })
    expect(Math.abs((invitation?.expires_at.getTime() ?? 0) - minutesFromNow(72 * 60).getTime())).toBeLessThan(5_000)
    expect(lines.join("\n")).not.toContain(token)
    expect(await auditsOf("invitation.sent")).toMatchObject([
      { actor_id: member.user.id, metadata: { kind: "school_staff", school_id: school.id, position: "educator" } },
    ])
  }),
)

it(
  "DS-02, ED-14, ED-15 : chaque refus sous son champ, sans invitation",
  inRollback(async () => {
    const { school, schoolWith } = await structure()
    await direction(school, {}, { position: "head" })
    const { contact } = await create("users", { role: "teacher" })
    const member = await field()
    const send = (given: Record<string, string>, target = school) => member.post(path(target), input(given))
    refused(await send({ position: "" }), { position: ["Choisissez une fonction."] })
    refused(await member.post(path(school), { ...input(), position: ["deputy"] }), { position: ["Choisissez une fonction."] })
    refused(await send({ position: "head" }), { position: ["Cet établissement a déjà un chef d'établissement actif."] })
    refused(await send({ contact: contact ?? "" }), { contact: ["Ce numéro a déjà un compte Lnclass."] })
    refused(await send({ contact: "08 11 22 33 44" }), {
      contact: ["Saisissez un numéro ivoirien à 10 chiffres, par exemple 01 02 03 04 05."],
    })
    refused(await send({}, await schoolWith({ status: "inactive" })), { school: ["Cet établissement n'est pas actif."] })
    expect(await kept()).toEqual([])

    await invite("a".repeat(32), {
      kind: "school_staff",
      team_role: null,
      school_id: school.id,
      position: "deputy",
      contact: "0799000009",
      expires_at: minutesFromNow(60),
    })
    refused(await send({}), { contact: ["Une invitation attend déjà ce numéro."] })
    expect(await kept()).toHaveLength(1)
  }),
)

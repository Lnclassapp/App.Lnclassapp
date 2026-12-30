import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { CreatedInvitation } from "#contracts/teams/invitations.ts"
import invitations from "#server/api/teams/invitations.routes.ts"
import { captureLogs } from "#server/http/log.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf, digest, expectSecret, invite, minutesFromNow, refused } from "../identity/support.ts"

withDatabase()
testApp(invitations)

const PATH = "/api/teams/invitations"
const input = (given: Record<string, string> = {}) => ({ contact: "01 00 00 00 09", team_role: "content", ...given })
const kept = () => db().selectFrom("invitations").selectAll().orderBy("id").execute()

it(
  "réservé à l'administration de l'équipe : 403 pour le contenu, le terrain et les autres rôles, rien n'est écrit",
  inRollback(async () => {
    await expectRights(`GET ${PATH}/new`, { visitor: 401, student: 403, teacher: 403, school_admin: 403, team: 200 })
    await expectRights(`POST ${PATH}`, { visitor: 401, student: 403, teacher: 403, school_admin: 403, team: 200 }, { body: input() })
    for (const team_role of ["content", "field"]) {
      const member = await signInAs("team", { team_role })
      expect((await member.get(`${PATH}/new`)).status).toBe(403)
      expect((await member.post(PATH, input())).status).toBe(403)
    }
    expect(await kept()).toEqual([])
  }),
)

it(
  "l'invitation est créée : le lien n'est rendu que dans cette réponse, ni dans le message ni dans le journal",
  inRollback(async () => {
    const admin = await signInAs("team")
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    const reply = await admin.post<CreatedInvitation>(PATH, input()).finally(() => captureLogs(null))
    expect(reply.status).toBe(200)
    expectSecret(reply)
    const { url, ...shown } = reply.json
    expect(shown).toEqual({ contact: "01 00 00 00 09", teamRole: "content", flash: { kind: "notice", message: "Invitation créée" } })
    const token = url.replace("http://localhost/invitations/", "")
    const [invitation, ...others] = await kept()
    expect(others).toEqual([])
    expect(invitation).toMatchObject({
      kind: "team",
      contact: "0100000009",
      team_role: "content",
      invited_by_id: admin.user.id,
      token_digest: digest(token),
    })
    expect(Math.abs((invitation?.expires_at.getTime() ?? 0) - minutesFromNow(72 * 60).getTime())).toBeLessThan(5_000)
    expect(lines.join("\n")).not.toContain(token)
    expect(await auditsOf("invitation.sent")).toMatchObject([{ actor_id: admin.user.id }])
  }),
)

it(
  "numéro invalide, rôle oublié, numéro déjà lié à un compte, invitation en cours : chacun sous son champ",
  inRollback(async () => {
    const admin = await signInAs("team")
    refused(await admin.post(PATH, input({ contact: "08 11 22 33 44" })), {
      contact: ["Saisissez un numéro ivoirien à 10 chiffres, par exemple 01 02 03 04 05."],
    })
    refused(await admin.post(PATH, input({ team_role: "" })), { team_role: ["Choisissez le rôle de la personne invitée."] })
    refused(await admin.post(PATH, input({ contact: admin.user.contact ?? "" })), { contact: ["Ce numéro a déjà un compte Lnclass."] })
    expect((await admin.post(PATH, {})).status).toBe(400)
    expect(await kept()).toEqual([])
    await invite("a".repeat(32))
    refused(await admin.post(PATH, input()), { contact: ["Une invitation attend déjà ce numéro."] })
  }),
)

it(
  "une invitation expirée, jamais acceptée, est révoquée et le numéro invité de nouveau",
  inRollback(async () => {
    const expired = await invite("a".repeat(32), { expires_at: minutesFromNow(-1) })
    expect((await (await signInAs("team")).post(PATH, input())).status).toBe(200)
    const [first, second] = await kept()
    expect([first?.id, first?.revoked_at === null, second?.revoked_at]).toEqual([expired.id, false, null])
  }),
)

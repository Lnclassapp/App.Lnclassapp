import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { AccountLookupModel } from "#contracts/teams/account-lookups.ts"
import accountLookups from "#server/api/teams/account-lookups.routes.ts"
import secondFactorResets from "#server/api/teams/second-factor-resets.routes.ts"
import { clientFor, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { auditsOf, ownedBy } from "./accounts-support.ts"

withDatabase()
testApp([secondFactorResets, accountLookups])

const path = (user: { public_id: string }) => `/api/teams/members/${user.public_id}/second-factor-reset`
const protect = async <T extends { id: number }>(user: T): Promise<T> => {
  await create("totp_credentials", { user_id: user.id, confirmed_at: new Date() })
  await create("backup_codes", { user_id: user.id })
  return user
}
const member = (team_role: string) =>
  create("users", { role: "team", team_role, first_name: "Yao", last_name: "Kouassi", contact: "0700000077" })

it(
  "le second facteur d'un autre membre s'efface avec ses sessions ; la recherche dit « non activé »",
  inRollback(async () => {
    const [admin, target] = [await signInAs("team"), await protect(await member("content"))]
    await clientFor(target)
    const confirmed = async () =>
      (await admin.get<AccountLookupModel>("/api/teams/accounts?contact=0700000077")).json.account?.secondFactorConfirmed
    expect(await confirmed()).toBe(true)

    expect(await admin.post(path(target))).toMatchObject({
      status: 200,
      json: { flash: { kind: "notice", message: "Second facteur réinitialisé pour Yao Kouassi." } },
    })

    for (const table of ["totp_credentials", "backup_codes", "sessions"] as const) expect(await ownedBy(table, target), table).toBe(0)
    expect(await ownedBy("sessions", admin.user)).toBe(1)
    expect(await auditsOf("totp.reset")).toMatchObject([{ actor_id: admin.user.id, subject_id: target.id }])
    expect(await confirmed()).toBe(false)
  }),
)

it(
  "403 sans rien changer : le sien, un compte hors de l'équipe, et tout geste de content, field, d'un enseignant, d'un élève ou d'une direction (B-001)",
  inRollback(async () => {
    const [admin, target] = [await signInAs("team"), await protect(await member("admin"))]
    await protect(admin.user)
    for (const user of [admin.user, await create("users", { role: "teacher" })]) expect((await admin.post(path(user))).status).toBe(403)
    for (const client of [
      await signInAs("team", { team_role: "content" }),
      await signInAs("team", { team_role: "field" }),
      await signInAs("teacher"),
      await signInAs("student"),
      await signInAs("school_admin"),
    ])
      expect((await client.post(path(target))).status).toBe(403)
    for (const user of [target, admin.user])
      expect([await ownedBy("totp_credentials", user), await ownedBy("backup_codes", user)]).toEqual([1, 1])
    expect(await auditsOf("totp.reset")).toEqual([])
  }),
)

it(
  "un compte inconnu : 404 ; un visiteur : la connexion ; un élève : 403",
  inRollback(async () => {
    expect((await (await signInAs("team")).post(path({ public_id: "inconnu" }))).status).toBe(404)
    expect((await visitor().post(path({ public_id: "inconnu" }))).status).toBe(401)
    // Hors de l'équipe, la réponse ne dit pas si le compte existe.
    expect((await (await signInAs("student")).post(path({ public_id: "inconnu" }))).status).toBe(403)
  }),
)

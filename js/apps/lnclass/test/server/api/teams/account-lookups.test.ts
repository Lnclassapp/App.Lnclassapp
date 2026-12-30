import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, expect, it } from "vitest"
import type { AccountLookupModel } from "#contracts/teams/account-lookups.ts"
import accountLookups from "#server/api/teams/account-lookups.routes.ts"
import { captureLogs } from "#server/http/log.ts"
import { expectRights, type SignedInClient, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { person } from "./accounts-support.ts"

withDatabase()
testApp(accountLookups)
afterEach(() => captureLogs(null))

const PATH = "/api/teams/accounts"
const lookup = async (client: SignedInClient, contact: string) =>
  (await client.get<AccountLookupModel>(`${PATH}?${new URLSearchParams({ contact })}`)).json
const gestures = async (client: SignedInClient, contact: string) => {
  const { account } = await lookup(client, contact)
  return account && [account.canIssueCode, account.canResetSecondFactor, account.canDelete]
}
/** Un membre dont le second facteur est actif. */
const member = async () => {
  const user = await create("users", { role: "team", team_role: "content", first_name: "Yao", last_name: "Kouassi", contact: "0700000077" })
  await create("totp_credentials", { user_id: user.id, confirmed_at: new Date() })
  return user
}

it(
  "les droits",
  inRollback(() => expectRights(`GET ${PATH}`, { visitor: 401, student: 403, teacher: 403, school_admin: 403, team: 200 })),
)

it(
  "sans numéro, la page le demande ; un numéro inconnu, partiel ou blanc ne trouve rien",
  inRollback(async () => {
    await person()
    const admin = await signInAs("team")
    expect((await admin.get(PATH)).json).toEqual({ contact: "", account: null })
    for (const contact of ["0511223345", "05112233"]) expect(await lookup(admin, contact)).toEqual({ contact, account: null })
    expect(await lookup(admin, "   ")).toEqual({ contact: "", account: null })
  }),
)

it(
  "un élève se trouve par son numéro sous toutes ses formes ; aucun identifiant interne, et le numéro ne va pas au journal",
  inRollback(async () => {
    const student = await person()
    const classroom = await create("classrooms", { name: "Tle D 2" })
    await create("classroom_students", { student_id: student.id, classroom_id: classroom.id, primary: true })
    const admin = await signInAs("team")
    const lines: unknown[] = []
    captureLogs((line) => lines.push(JSON.parse(line)))
    for (const contact of ["0511223344", "+225 05 11 22 33 44"])
      expect(await lookup(admin, contact)).toEqual({
        contact,
        account: {
          publicId: student.public_id,
          displayName: "Awa Koné",
          photoUrl: null,
          role: "student",
          ownAccount: false,
          classroomName: "Tle D 2",
          teamRole: null,
          secondFactorConfirmed: false,
          canIssueCode: true,
          canResetSecondFactor: false,
          canDelete: true,
        },
      })
    expect(lines).not.toHaveLength(0)
    expect(JSON.stringify(lines)).not.toMatch(/0511223344|05(\+|%20| )11/)
  }),
)

it(
  "un autre membre se réinitialise ; son propre compte n'a aucun geste",
  inRollback(async () => {
    await member()
    const admin = await signInAs("team", { contact: "0700000099" })
    expect((await lookup(admin, "0700000077")).account).toMatchObject({
      role: "team",
      teamRole: "content",
      secondFactorConfirmed: true,
      canResetSecondFactor: true,
      canDelete: false,
    })
    expect((await lookup(admin, "0700000099")).account?.ownAccount).toBe(true)
    expect(await gestures(admin, "0700000099")).toEqual([false, false, false])
  }),
)

it(
  "les gestes suivent le sous-rôle : field a le code d'un élève seulement, content n'en a aucun (B-001)",
  inRollback(async () => {
    await person()
    await member()
    const [field, content] = [await signInAs("team", { team_role: "field" }), await signInAs("team", { team_role: "content" })]
    expect(await gestures(field, "0511223344")).toEqual([true, false, false])
    for (const [client, contact] of [
      [field, "0700000077"],
      [content, "0511223344"],
      [content, "0700000077"],
    ] as const)
      expect(await gestures(client, contact)).toEqual([false, false, false])
  }),
)

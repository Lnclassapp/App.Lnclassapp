import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { SignedInClient } from "../../../support/index.ts"

export const person = (overrides: Partial<Parameters<typeof create<"users">>[1]> = {}) =>
  create("users", { role: "student", first_name: "Awa", last_name: "Koné", contact: "0511223344", ...overrides })
export type Person = Awaited<ReturnType<typeof person>>

/** Ce qu'un compte dépose dans une table qui porte son user_id. */
type Owned = "sessions" | "pin_recovery_codes" | "totp_credentials" | "backup_codes" | "analytics_events" | "analytics_weekly_actives"
export const ownedBy = async (table: Owned, user: { id: number }): Promise<number> =>
  (await db().selectFrom(table).select("id").where("user_id", "=", user.id).execute()).length

export const auditsOf = (action: string) =>
  db().selectFrom("audit_events").select(["actor_id", "subject_type", "subject_id", "metadata"]).where("action", "=", action).execute()

export const requestFor = (user: { id: number }, requested_on: string, recorder: { id: number }) =>
  create("account_deletion_requests", { user_id: user.id, requested_on, recorded_by_id: recorder.id, status: "pending" })
export const requests = () => db().selectFrom("account_deletion_requests").selectAll().orderBy("id").execute()

/** Les quatre gestes sur la demande d'un compte, avec le statut de chacun. */
export async function statusesOn(client: SignedInClient, path: string, body: object): Promise<number[]> {
  const replies = [await client.get(`${path}/new`), await client.get(path), await client.post(path, body), await client.delete(path)]
  return replies.map(({ status }) => status)
}

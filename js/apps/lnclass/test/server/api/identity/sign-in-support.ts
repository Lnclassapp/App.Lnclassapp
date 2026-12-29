import { db, sql } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { hashSync } from "@node-rs/bcrypt"
import { afterEach, vi } from "vitest"
import type { SignInModel } from "#contracts/identity/sessions.ts"
import type { StudentEntryModel } from "#contracts/identity/student-entries.ts"
import knownDeviceAccounts from "#server/api/identity/known-device-accounts.routes.ts"
import sessions from "#server/api/identity/sessions.routes.ts"
import studentEntries from "#server/api/identity/student-entries.routes.ts"
import teacherEntries from "#server/api/identity/teacher-entries.routes.ts"
import type { Role } from "#server/http/env.ts"
import { type Client, type SignedInClient, signInAs, type UserRow } from "../../../support/index.ts"

export const ENTRY_ROUTES = [sessions, knownDeviceAccounts, studentEntries, teacherEntries]
export const RATE_LIMITED = "Trop de tentatives en une minute. Patientez un instant, puis réessayez."
export const SIGNED_IN = { kind: "notice", message: "Connexion réussie" }
export const STUDENT_APP =
  "Mozilla/5.0 (Linux; Android 13; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 Hotwire Native Android; LnclassStudentAndroid/1.0"
export const TEACHER_APP = STUDENT_APP.replace("LnclassStudentAndroid", "LnclassTeacherAndroid")
export const from = (userAgent: string) => ({ headers: { "User-Agent": userAgent } })
export const fromIp = (ip: string) => ({ headers: { "X-Forwarded-For": ip } })

const pin_digest = hashSync("2468", { cost: 4 })
/** Un compte neuf au code 2468, avec son établissement, jamais connecté. */
export async function account(role: Role, overrides: Parameters<typeof create<"users">>[1] = {}): Promise<UserRow & { contact: string }> {
  const { user }: SignedInClient = await signInAs(role, { pin_digest, ...overrides })
  await db().deleteFrom("sessions").where("user_id", "=", user.id).execute()
  return { ...user, contact: user.contact ?? "" }
}

type Refusal = { redirect?: string; flash?: { kind: string; message: string } }
export type SignInReply = SignInModel & Refusal
export type StudentReply = StudentEntryModel & Refusal
type Options = Parameters<Client["post"]>[2]
export const signIn = (client: Client, body: object, options?: Options) => client.post<SignInReply>("/api/session", body, options)
export const enter = (client: Client, body: object, options?: Options) => client.post<StudentReply>("/api/student", body, options)

/** Numéro et code ensemble, le parcours le plus court vers une session. */
export const both = ({ contact }: { contact: string }, pin = "2468") => ({ contact, pin })
/** Se connecte puis se déconnecte : l'appareil garde le compte. */
export async function remember(client: Client, user: { contact: string }): Promise<void> {
  await signIn(client, both(user))
  await client.delete("/api/session")
}

export const countSessions = async (userId?: number): Promise<number> => {
  const rows = db().selectFrom("sessions").select("id")
  return (await (userId === undefined ? rows : rows.where("user_id", "=", userId)).execute()).length
}
export const failedAttempts = async (contact: string): Promise<number> =>
  (await db().selectFrom("login_attempts").select("id").where("contact", "=", contact).where("succeeded", "=", false).execute()).length
export const deviceAccounts = () => db().selectFrom("known_device_accounts").selectAll().orderBy("id").execute()
export const publicIdOf = async ({ id }: { id: number }): Promise<string> =>
  (await db().selectFrom("known_device_accounts").select("public_id").where("user_id", "=", id).executeTakeFirstOrThrow()).public_id
/** Cinq codes faux déjà comptés : le numéro est verrouillé. */
export async function lock(contact: string): Promise<void> {
  for (let index = 0; index < 5; index++) await create("login_attempts", { contact, succeeded: false, kind: "pin", created_at: new Date() })
}
export const clearCache = () => sql`DELETE FROM solid_cache_entries`.execute(db())

export const travel = (ms: number): void => void vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms })
export const MINUTE = 60_000
afterEach(() => void vi.useRealTimers())

import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { SecretDigest } from "@lnclass/domain/identity/entities/secret-digest"
import { activeRecordEncryption, cookieJar, type Json } from "@lnclass/rails-compat"
import { expect } from "vitest"
import { config, keys, secretDigestKey } from "#server/config.ts"
import { Cookies } from "#server/http/cookies.ts"
import { randomTotpSecret, totpCode, totpStep } from "#server/infrastructure/identity/repositories/totp.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { type Client, clientFor, type Reply, type UserRow } from "../../../support/index.ts"

export const RATE_LIMITED = "Trop de tentatives en une minute. Patientez un instant, puis réessayez."
export const minutesFromNow = (minutes: number): Date => new Date(Date.now() + minutes * 60_000)
export const digest = (secret: string): string => SecretDigest.hmac(secret, { key: secretDigestKey() })
export const cipher = activeRecordEncryption(config().encryption).randomized

type Refusal = { errors: Record<string, string[]> }
export function refused(reply: Reply<unknown>, errors: Record<string, string[]>, status = 422): void {
  expect({ status: reply.status, errors: (reply.json as Refusal).errors }).toEqual({ status, errors })
}

/** secret_response : ni navigateur, ni proxy ne gardent la réponse. */
export const expectSecret = ({ headers }: Reply<unknown>): void =>
  expect([headers.get("cache-control"), headers.get("pragma")]).toEqual(["no-store", "no-cache"])

export const userWith = (contact: string) => db().selectFrom("users").selectAll().where("contact", "=", contact).executeTakeFirst()
export const canSignIn = async (contact: string, pin: string): Promise<boolean> =>
  (await new UserRepository().authenticate({ contact, pin })) !== null
export const auditsOf = (action: string) => db().selectFrom("audit_events").selectAll().where("action", "=", action).execute()
export const accounts = async (): Promise<number> => (await db().selectFrom("users").select("id").execute()).length

export async function invite(token: string, attributes: Partial<Parameters<typeof create<"invitations">>[1]> = {}) {
  return create("invitations", {
    contact: "0100000009",
    team_role: "content",
    token_digest: digest(token),
    expires_at: minutesFromNow(72 * 60),
    ...attributes,
  })
}

/** Une valeur de la session Rails (cookie chiffré) que garde le navigateur. */
export const railsSession = (client: Client, key: string): Json =>
  new Cookies({
    jar: cookieJar(keys()),
    header: [...client.cookies].map(([name, raw]) => `${name}=${raw}`).join("; "),
    secure: false,
  }).session.get(key)

export type Member = { user: UserRow; client: Client; secret: string }
/** Un compte de l'équipe entré avec son code secret, sans le second facteur. enrolled : TOTP déjà confirmé. */
export async function unverifiedMember({ enrolled = true } = {}): Promise<Member> {
  const user = await create("users", { role: "team" })
  const secret = randomTotpSecret()
  if (enrolled) await create("totp_credentials", { user_id: user.id, secret: cipher.encrypt(secret), confirmed_at: new Date() })
  return { user, secret, client: await clientFor(user, { isVerified: false }) }
}
export const currentCode = (secret: string): string => totpCode(secret, totpStep(new Date()))

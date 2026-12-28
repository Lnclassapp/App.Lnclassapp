import { CredentialsInput } from "@lnclass/domain/identity/dtos/credentials-input"
import { NumberEntryInput } from "@lnclass/domain/identity/dtos/number-entry-input"
import type { KnownDevice } from "@lnclass/domain/identity/entities/known-device"
import type { KnownDeviceAccount } from "@lnclass/domain/identity/entities/known-device-account"
import { Authenticate, type AuthenticateDependencies } from "@lnclass/domain/identity/use-cases/authenticate"
import { AuthenticateOnKnownDevice } from "@lnclass/domain/identity/use-cases/authenticate-on-known-device"
import { ListDeviceAccounts } from "@lnclass/domain/identity/use-cases/list-device-accounts"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Failure } from "@lnclass/domain/shared/result"
import type { EntryErrors, KnownAccountModel, KnownAccountsModel } from "#contracts/identity/sessions.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { clearKnownDeviceToken, DEVICE_COOKIE, knownDeviceToken, redirectToHome, startSession } from "#server/http/authentication.ts"
import { clientIp, lnclassApp, userAgent } from "#server/http/client.ts"
import type { AppContext } from "#server/http/env.ts"
import { markSecret } from "#server/http/protection.ts"
import { claimPinAttempt, releasePinAttempt } from "#server/http/rate-limit.ts"
import { redirectTo, sendErrors, sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { KnownDeviceRepository } from "#server/infrastructure/identity/repositories/known-device-repository.ts"
import { LoginAttemptRepository } from "#server/infrastructure/identity/repositories/login-attempt-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

export const authenticationDependencies = (): AuthenticateDependencies => ({
  users: new UserRepository(),
  loginAttempts: new LoginAttemptRepository(),
  sessions: new SessionRepository(),
  auditLog: new AuditLogRepository(),
  digestKey: secretDigestKey(),
  clock: systemClock,
})

/** D'où vient la demande : l'adresse, le navigateur, et la coque Android ou le site. */
export const requestOrigin = (c: AppContext) => ({
  ip: clientIp(c),
  userAgent: c.req.header("user-agent") ?? null,
  client: lnclassApp(userAgent(c)) ?? "web",
})

/** Le même objet que rend le use case : un code faux, et rien d'autre. */
export const isWrongPin = (result: Failure): boolean => result.errors === Authenticate.INVALID

type Sent = { device_account?: string | undefined; pin?: string | undefined }
export type KnownDeviceEntry = {
  /** L'adresse de l'écran, quand l'appareil n'est plus reconnu. */
  path: string
  /** L'écran « Bonjour <prénom> », prêt à recevoir des erreurs. */
  screen: (known: KnownAccountsModel) => { errors: EntryErrors }
  wrongApp: (c: AppContext, result: Failure) => Response
}

/** L'appareil et ses comptes, par son cookie. Un cookie falsifié, inconnu ou sans compte valide est effacé. */
export async function knownDevice(c: AppContext): Promise<KnownDevice | null> {
  const token = knownDeviceToken(c)
  const listing = new ListDeviceAccounts({ devices: new KnownDeviceRepository(), digestKey: secretDigestKey(), clock: systemClock })
  const found = token === null ? null : await listing.call({ token })
  const device = found?.ok ? found.value : null
  if (!device && c.var.cookies.has(DEVICE_COOKIE)) clearKnownDeviceToken(c)
  return device
}

/** Le compte demandé, sinon le premier ; un compte étranger à l'appareil vaut le premier. */
export function selectKnownAccounts(device: KnownDevice, publicId: string | undefined): KnownAccountsModel {
  const account = device.accounts.find((candidate) => candidate.publicId === publicId) ?? device.primary
  if (!account) throw new Error("un appareil reconnu a au moins un compte")
  return { account: toModel(account), others: device.accounts.filter((other) => other !== account).map(toModel) }
}
const toModel = ({ publicId, firstName, initial, maskedContact }: KnownDeviceAccount): KnownAccountModel => ({
  publicId,
  firstName,
  initial,
  maskedContact,
})

/** Le modèle de l'écran reconnu ; null si l'appareil ne l'est pas. Un prénom ne reste dans aucun cache. */
export async function knownAccounts(c: AppContext, publicId: string | undefined): Promise<KnownAccountsModel | null> {
  const device = await knownDevice(c)
  if (!device) return null
  markSecret(c)
  return selectKnownAccounts(device, publicId)
}

/** Le code seul, pour un compte de l'appareil. */
export async function signInOnKnownDevice(c: AppContext, sent: Sent, entry: KnownDeviceEntry): Promise<Response> {
  const known = await knownAccounts(c, sent.device_account)
  if (!known) return redirectTo(c, entry.path)
  if (!(await claimPinAttempt(c))) return tooMany(c, entry.screen(known))

  const result = await new AuthenticateOnKnownDevice({
    devices: new KnownDeviceRepository(),
    // Comme en Rails, sans journal d'usage : la connexion par appareil reconnu n'écrit pas login_succeeded.
    authenticate: new Authenticate(authenticationDependencies()),
    digestKey: secretDigestKey(),
    clock: systemClock,
  }).call({ token: knownDeviceToken(c), publicId: sent.device_account ?? "", pin: sent.pin ?? "", ...requestOrigin(c) })
  if (result.ok || !isWrongPin(result)) await releasePinAttempt(c)

  if (!result.ok) {
    if (result.code === "conflict") return entry.wrongApp(c, result)
    if (isWrongPin(result)) return sendErrors(c, { pin: [t("identity.sessions.known_account.wrong_pin")] }, 422, entry.screen(known))
  }
  const signedIn = async ({ token }: { token: string }) => {
    await startSession(c, token)
    return redirectToHome(c, { notice: t("identity.sessions.create.signed_in") })
  }
  return sendResult(c, result, signedIn, { modelKey: [NumberEntryInput.modelKey, CredentialsInput.modelKey], extra: entry.screen(known) })
}

/** Trop de tentatives : le même écran, le message en tête. */
export async function refuseKnownTooMany(c: AppContext, sent: Sent, entry: KnownDeviceEntry): Promise<Response> {
  const known = await knownAccounts(c, sent.device_account)
  return known ? tooMany(c, entry.screen(known)) : redirectTo(c, entry.path)
}

export const tooMany = (c: AppContext, screen: { errors: EntryErrors }): Response =>
  sendErrors(c, { base: [t("errors.codes.rate_limited")] }, 429, screen)

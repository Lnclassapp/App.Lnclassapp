import { databaseTransaction } from "@lnclass/db"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { User } from "@lnclass/domain/identity/entities/user"
import { UpdateSelfPolicy } from "@lnclass/domain/identity/policies/update-self-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { ErrorRecord, Errors } from "@lnclass/domain/shared/errors"
import { failure, type Result } from "@lnclass/domain/shared/result"
import { HTTPException } from "hono/http-exception"
import { hasTranslation, t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { startSession, terminateSession } from "#server/http/authentication.ts"
import { clientIp, userAgent } from "#server/http/client.ts"
import type { AppContext } from "#server/http/env.ts"
import { errorMessage } from "#server/http/errors.ts"
import { SIGN_IN_PATH } from "#server/http/paths.ts"
import { flashOf, lockedMessage, redirectTo, sendResult } from "#server/http/responses.ts"
import { PushSubscriptionRepository } from "#server/infrastructure/communication/repositories/push-subscription-repository.ts"
import { ProfileQuery, type ProfileQueryRow } from "#server/infrastructure/identity/queries/profile-query.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { KnownDeviceRepository } from "#server/infrastructure/identity/repositories/known-device-repository.ts"
import { LoginAttemptRepository } from "#server/infrastructure/identity/repositories/login-attempt-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

export const PROFILE_PATH = "/profile"

const found = <T>(value: T | null): T => {
  if (value === null) throw new HTTPException(404)
  return value
}

/** Toujours le compte de la session, jamais un paramètre. */
export const ownProfile = async ({ userId, schoolId }: Actor): Promise<ProfileQueryRow> =>
  found(await new ProfileQuery().call({ userId, currentSchoolId: schoolId }))
export const ownUser = async ({ userId }: Actor): Promise<User> => found(await new UserRepository().find({ id: userId }))

/** tone_t : « clé_student » pour un élève si elle existe, sinon « clé ». */
export const toneOf = ({ isStudent }: Actor, key: string): string =>
  t(isStudent && hasTranslation(`${key}_student`) ? `${key}_student` : key)

/** Succès dit dans la page : la fenêtre se ferme et la page en dessous se relit (Turbo Stream de Rails). */
export const saved = (c: AppContext, message: string, kind: "notice" | "info" = "notice"): Response =>
  c.json({ flash: flashOf({ [kind]: message }) })

export const selfDependencies = () => ({
  auditLog: new AuditLogRepository(),
  transaction: databaseTransaction,
  policy: new UpdateSelfPolicy(),
  clock: systemClock,
})

/** Ce que demandent ChangeOwnContact et ChangeOwnPin. */
export const credentialDependencies = () => ({
  ...selfDependencies(),
  users: new UserRepository(),
  sessions: new SessionRepository(),
  pushSubscriptions: new PushSubscriptionRepository(),
  loginAttempts: new LoginAttemptRepository(),
  devices: new KnownDeviceRepository(),
  digestKey: secretDigestKey(),
})

export const origin = (c: AppContext) => ({ ip: clientIp(c), userAgent: userAgent(c) })

type CredentialReply = {
  input: { readonly errors: Errors }
  modelKey: string
  /** Les codes dits en alerte en tête du formulaire, pas sous leur champ (UDR-0041). */
  alerts: Readonly<Record<string, string>>
  changed: string
}

/** Fin commune du changement de numéro et de code secret : nouvelle session, ou session fermée si ces échecs verrouillent le compte. */
export async function sendCredentialChange(
  c: AppContext,
  result: Result<{ readonly token: string }>,
  { input, modelKey, alerts, changed }: CredentialReply,
): Promise<Response> {
  if (!result.ok && result.code === "locked") {
    await terminateSession(c)
    // 401 et non 200 : la session est fermée, l'écran repart du serveur au lieu de garder la page de la personne.
    return c.json({ redirect: SIGN_IN_PATH, flash: flashOf({ alert: lockedMessage(result.errors.retry_after?.[0]) }) }, 401)
  }
  const shown = result.ok ? result : failure(result.code, asAlerts(result.errors, alerts, modelKey))
  return sendResult(
    c,
    shown,
    async ({ token }) => {
      await startSession(c, token, { remember: false })
      return redirectTo(c, PROFILE_PATH, { notice: changed })
    },
    { input },
  )
}

function asAlerts(errors: ErrorRecord, alerts: Readonly<Record<string, string>>, modelKey: string): ErrorRecord {
  const base = [...(errors.base ?? [])]
  const others: Record<string, ErrorRecord[string]> = {}
  for (const [attribute, entries] of Object.entries(errors)) {
    if (attribute === "base") continue
    const announced = entries.filter((entry) => entry === alerts[attribute])
    base.push(...announced.map((entry) => errorMessage(attribute, entry, { modelKey })))
    if (announced.length < entries.length) others[attribute] = entries.filter((entry) => !announced.includes(entry))
  }
  return base.length > 0 ? { ...others, base } : others
}

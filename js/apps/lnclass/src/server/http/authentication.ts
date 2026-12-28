import type { SessionState } from "@lnclass/domain/identity/entities/session-state"
import { SessionPolicy } from "@lnclass/domain/identity/policies/session-policy"
import { RememberDeviceAccount } from "@lnclass/domain/identity/use-cases/remember-device-account"
import { ResolveSession } from "@lnclass/domain/identity/use-cases/resolve-session"
import { SignOut } from "@lnclass/domain/identity/use-cases/sign-out"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { MiddlewareHandler } from "hono"
import { secretDigestKey } from "#server/config.ts"
import { PushSubscriptionRepository } from "#server/infrastructure/communication/repositories/push-subscription-repository.ts"
import { HomeDestinationQuery } from "#server/infrastructure/identity/queries/home-destination-query.ts"
import { KnownDeviceRepository } from "#server/infrastructure/identity/repositories/known-device-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import type { AppContext, AppEnv } from "./env.ts"
import { HOME_PATHS, SECOND_FACTOR_ENROLLMENT_PATH, SECOND_FACTOR_PATH } from "./paths.ts"
import { redirectTo } from "./responses.ts"

export const SESSION_TOKEN_COOKIE = "session_token"
export const DEVICE_COOKIE = "device_token"
/** RELOAD_FLASH de Rails : une session ouverte ou fermée recharge le document entier. */
const RELOAD_HEADER = "X-Lnclass-Reload"

const yearsFrom = (now: Date, years: number): Date => {
  const at = new Date(now)
  at.setUTCFullYear(at.getUTCFullYear() + years)
  return at
}
const textCookie = (c: AppContext, name: string): string | null => {
  const value = c.var.cookies.signed(name)
  return typeof value === "string" && value.trim() !== "" ? value : null
}

/** Session absente, falsifiée ou expirée : ni session ni acteur, jamais une erreur. */
async function resolve(c: AppContext): Promise<void> {
  c.set("actor", null)
  c.set("session", null)
  const token = textCookie(c, SESSION_TOKEN_COOKIE)
  if (token === null) return
  const result = await new ResolveSession({
    sessions: new SessionRepository(),
    users: new UserRepository(),
    policy: new SessionPolicy(),
    digestKey: secretDigestKey(),
    clock: systemClock,
  }).call({ token })
  if (!result.ok) return
  c.set("actor", result.value.actor)
  c.set("session", result.value.session)
}

/** Lit qui demande, avant toute garde. Pendant le rendu d'une page, la session est déjà lue. */
export const authentication: MiddlewareHandler<AppEnv> = async (c, next) => {
  const page = c.env?.page
  if (page) {
    c.set("actor", page.actor)
    c.set("session", page.session)
  } else await resolve(c)
  await next()
}

export const secondFactorPath = (session: SessionState): string =>
  session.secondFactorConfirmed ? SECOND_FACTOR_PATH : SECOND_FACTOR_ENROLLMENT_PATH

/** Le jeton d'appareil en clair ; null s'il manque ou s'il est falsifié. */
export const knownDeviceToken = (c: AppContext): string | null => textCookie(c, DEVICE_COOKIE)
export const rememberKnownDeviceToken = (c: AppContext, token: string): void =>
  c.var.cookies.setSigned(DEVICE_COOKIE, token, { expires: yearsFrom(new Date(), 1) })
export const clearKnownDeviceToken = (c: AppContext): void => c.var.cookies.delete(DEVICE_COOKIE)

/**
 * Pose la session : nouvel identifiant de session Rails et nouveau cookie à chaque connexion (ADR-0050).
 * remember: false après un changement de code ou de numéro : les lignes de l'appareil viennent d'être révoquées.
 */
export async function startSession(c: AppContext, token: string, { remember = true }: { remember?: boolean } = {}): Promise<void> {
  c.var.cookies.session.reset()
  c.var.cookies.setSigned(SESSION_TOKEN_COOKIE, token, { expires: yearsFrom(new Date(), 20) })
  c.header(RELOAD_HEADER, "1")
  await resolve(c)
  if (remember) await rememberDeviceAccount(c)
}

/** Session complète seulement : un compte de l'équipe sans second facteur vérifié n'a pas d'acteur, il est retenu après son code. */
export async function rememberDeviceAccount(c: AppContext): Promise<void> {
  await resolve(c)
  const { session, actor } = c.var
  if (!session || !actor) return
  const result = await new RememberDeviceAccount({
    devices: new KnownDeviceRepository(),
    digestKey: secretDigestKey(),
    clock: systemClock,
  }).call({ token: knownDeviceToken(c), userId: session.userId })
  if (result.ok) rememberKnownDeviceToken(c, result.value)
}

/** Ferme la session. Clear-Site-Data vide le cache HTTP ; jamais « storage », qui effacerait les files hors connexion d'autres comptes. */
export async function terminateSession(c: AppContext): Promise<void> {
  await new SignOut({
    sessions: new SessionRepository(),
    pushSubscriptions: new PushSubscriptionRepository(),
    policy: new SessionPolicy(),
    digestKey: secretDigestKey(),
  }).call({ token: textCookie(c, SESSION_TOKEN_COOKIE) ?? "" })
  c.var.cookies.delete(SESSION_TOKEN_COOKIE)
  c.var.cookies.session.reset()
  c.set("actor", null)
  c.set("session", null)
  c.header("Clear-Site-Data", '"cache"')
  c.header(RELOAD_HEADER, "1")
}

/** L'adresse d'accueil de la session ouverte ; le second facteur d'abord, s'il manque. */
export async function homePath(c: AppContext): Promise<string> {
  const { session, actor } = c.var
  if (actor) return HOME_PATHS[await new HomeDestinationQuery().call({ actor })]
  if (!session) throw new Error("homePath demande une session")
  return secondFactorPath(session)
}

/** redirect_to_home. */
export const redirectToHome = async (c: AppContext, flash: { notice?: string; alert?: string } = {}): Promise<Response> =>
  redirectTo(c, await homePath(c), flash)

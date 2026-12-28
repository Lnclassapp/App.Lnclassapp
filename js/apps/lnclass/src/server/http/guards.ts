import type { Env, MiddlewareHandler } from "hono"
import { secondFactorPath } from "./authentication.ts"
import type { AppEnv, Role, SessionEnv, SignedInEnv } from "./env.ts"
import { HOME_PATHS, SIGN_IN_PATH } from "./paths.ts"
import { forbidden, redirectTo } from "./responses.ts"

export type Guard =
  | { readonly kind: "open" }
  | { readonly kind: "session" }
  | { readonly kind: "actor"; readonly roles: readonly Role[] | null; readonly pending: boolean }

type SignedInOptions = {
  /** true : un enseignant sans établissement (compte en attente) passe aussi. En Rails : un contrôleur qui n'hérite pas d'AuthenticatedController. */
  pending?: boolean
}

/** La garde d'une route qui n'en déclare pas : connexion exigée. Le test des routes la refuse quand même : il faut choisir. */
export const DEFAULT_GUARD: Guard = { kind: "actor", roles: null, pending: false }

const guards = new WeakMap<object, Guard>()
export const guardOf = (handler: object): Guard | null => guards.get(handler) ?? null

/** Une garde se lit à l'enregistrement et s'applique avant tout autre code de la route (enforce) ; posée hors d'un *.routes.ts, elle refuse. */
function declare<E extends Env>(guard: Guard): MiddlewareHandler<E> {
  const handler: MiddlewareHandler<E> = async (c, next) => {
    if (!(c as unknown as { var: { guarded?: boolean } }).var.guarded) throw new Error("garde posée hors d'un fichier *.routes.ts")
    await next()
  }
  guards.set(handler, guard)
  return handler
}

/** allow_unauthenticated_access : visiteur admis ; c.var.actor peut être null. */
export const open = (): MiddlewareHandler<AppEnv> => declare({ kind: "open" })

/** allow_unverified_second_factor : une session suffit (écrans du second facteur, déconnexion). */
export const sessionOnly = (): MiddlewareHandler<SessionEnv> => declare({ kind: "session" })

/** Tout compte connecté ; un enseignant en attente est renvoyé à son écran d'attente. */
export const signedIn = ({ pending = false }: SignedInOptions = {}): MiddlewareHandler<SignedInEnv> =>
  declare({ kind: "actor", roles: null, pending })

/** allow_roles : un autre rôle reçoit 403. Le droit fin reste l'affaire des policies. */
export const roles = (...allowed: [Role, ...Role[]]): MiddlewareHandler<SignedInEnv> =>
  declare({ kind: "actor", roles: allowed, pending: false })

/** Teams::BaseController. */
export const team = (): MiddlewareHandler<SignedInEnv> => roles("team")

export const enforce =
  (guard: Guard): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    c.set("guarded", true)
    if (guard.kind === "open") return next()
    const { session, actor } = c.var
    if (!session) return c.json({ redirect: SIGN_IN_PATH }, 401)
    if (guard.kind === "session") return next()
    if (!actor) return redirectTo(c, secondFactorPath(session))
    // ADR-0063 : un enseignant sans école principale n'accède qu'à l'écran d'attente. Avant le rôle, comme en Rails.
    if (!guard.pending && actor.role === "teacher" && actor.schoolId === null) return redirectTo(c, HOME_PATHS.pending_account)
    if (guard.roles && !guard.roles.includes(actor.role)) return forbidden(c)
    return next()
  }

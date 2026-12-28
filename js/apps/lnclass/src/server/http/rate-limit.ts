import type { MiddlewareHandler } from "hono"
import { incrementCounter } from "#server/infrastructure/shared/cache.ts"
import { clientIp } from "./client.ts"
import type { AppContext, AppEnv } from "./env.ts"
import { tooManyRequests } from "./responses.ts"

export const MINUTE_MS = 60_000
export const HOUR_MS = 60 * MINUTE_MS

type Limit = {
  to: number
  withinMs: number
  /** controller_path par défaut en Rails (« identity/pin_resets ») ; deux routes au même scope partagent leur compteur. */
  scope: string
  /** Distingue deux limites d'un même scope. */
  name?: string
}
type RateLimit = Limit & {
  /** Qui compte : l'adresse par défaut, ou le compte (perAccount). */
  by?: (c: AppContext) => string | number
  /** if: de Rails ; faux : ni compté, ni refusé. */
  when?: (c: AppContext) => boolean | Promise<boolean>
  /** with: de Rails : la réponse du refus ; 429 nu par défaut. */
  refuse?: (c: AppContext) => Response | Promise<Response>
}

/** rate_limit de Rails, avec la même clé et la même fenêtre fixe. À déclarer après la garde. */
export function rateLimit({ by = clientIp, when, refuse = tooManyRequests, ...limit }: RateLimit): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (when && !(await when(c))) return next()
    return (await isWithin(limit, by(c))) ? next() : refuse(c)
  }
}

/** by: -> { current_actor.user_id } */
export const perAccount = (c: AppContext): number => {
  if (!c.var.actor) throw new Error("perAccount demande un compte connecté")
  return c.var.actor.userId
}
/** by: -> { current_actor&.user_id || request.remote_ip } */
export const perAccountOrIp = (c: AppContext): string | number => c.var.actor?.userId ?? clientIp(c)

/** Compte un essai ; faux au-delà du plafond. */
export async function isWithin({ to, withinMs, scope, name }: Limit, by: string | number): Promise<boolean> {
  const key = ["rate-limit", scope, name, by].filter((part) => part !== undefined).join(":")
  return (await incrementCounter(key, 1, { expiresInMs: withinMs })) <= to
}

const WRONG_PIN_LIMIT = { to: 5, withinMs: MINUTE_MS }
const wrongPinKey = (c: AppContext): string => `identity/wrong_pin:${clientIp(c)}`

/**
 * WrongPinLimit : cinq codes faux par minute et par adresse, quel que soit le point d'entrée. La place se prend avant l'essai
 * (des envois simultanés ne lisent pas tous 0) et se rend si le code n'était pas faux.
 */
export async function claimPinAttempt(c: AppContext): Promise<boolean> {
  const count = await incrementCounter(wrongPinKey(c), 1, { expiresInMs: WRONG_PIN_LIMIT.withinMs })
  if (count <= WRONG_PIN_LIMIT.to) return true
  await releasePinAttempt(c)
  return false
}
export async function releasePinAttempt(c: AppContext): Promise<void> {
  await incrementCounter(wrongPinKey(c), -1, { expiresInMs: WRONG_PIN_LIMIT.withinMs })
}

/** NumberEntryLimit : une classe entre ensemble derrière une seule adresse ; le plafond horaire borne qui teste des numéros. */
export const numberEntryLimits = (
  refuse: (c: AppContext) => Response | Promise<Response>,
): [MiddlewareHandler<AppEnv>, MiddlewareHandler<AppEnv>] => [
  rateLimit({ to: 120, withinMs: MINUTE_MS, scope: "identity/number_entries", refuse }),
  rateLimit({ to: 600, withinMs: HOUR_MS, scope: "identity/number_entries_hourly", name: "hourly", refuse }),
]

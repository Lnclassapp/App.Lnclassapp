import type { Actor } from "../../identity/entities/actor.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import { charLength, isBlank } from "../../shared/natural-key.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { PushSubscription } from "../entities/push-subscription.ts"
import type { PushSubscriptionPolicy } from "../policies/push-subscription-policy.ts"
import type { PushSubscriptionRepositoryPort } from "../ports/push-subscription-repository-port.ts"
import { present } from "./present.ts"
import { accountOf } from "./turn-on-push.ts"

const MAX_ENDPOINT = 2048
const MAX_KEY = 255
/**
 * L'adresse est appelée par le serveur à l'envoi : liste fermée des services de push des navigateurs (anti-SSRF), https sur le
 * port 443, sans identifiant. Un hôte se termine par l'un des suffixes, ou est dans la liste.
 */
const PUSH_HOSTS = ["fcm.googleapis.com", "android.googleapis.com", "updates.push.services.mozilla.com"]
const PUSH_HOST_SUFFIXES = [".push.apple.com", ".notify.windows.com"]
/** Au-delà, l'abonnement le plus ancien de l'élève est supprimé. */
const MAX_PER_USER = 5

/** Une adresse https au sens strict de la RFC 3986, comme URI.parse de Ruby : `new URL` corrige trop de saisies pour un filtre. */
const HTTPS_URI =
  /^https:\/\/@?((?:%[0-9a-f]{2}|[!$&-.0-9;=_a-z~])*)(?::(\d*))?(?:\/(?:%[0-9a-f]{2}|[!$&-.0-9:;=@_a-z~/])*)?(?:\?[^#]*)?(?:#(?:%[0-9a-f]{2}|[!$&-.0-9:;=@_a-z~/?])*)?$/i

const isPushHost = (host: string): boolean =>
  PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length)

function isEndpoint(value: unknown): value is string {
  // Toute lettre accentuée est refusée : 2048 octets sont alors 2048 caractères.
  if (typeof value !== "string" || value.length > MAX_ENDPOINT || !/^[\0-\x7f]*$/.test(value)) return false

  const [, host = "", port = ""] = HTTPS_URI.exec(value) ?? []
  // L'envoi lit l'adresse avec `new URL` : un hôte comme « %00.push.apple.com » passe la RFC mais ferait échouer chaque envoi.
  return (port === "" || Number(port) === 443) && isPushHost(host.toLowerCase()) && URL.canParse(value)
}

const isKey = (value: unknown): value is string => typeof value === "string" && !isBlank(value) && charLength(value) <= MAX_KEY

type Dependencies = {
  users: Pick<UserRepositoryPort, "find">
  subscriptions: PushSubscriptionRepositoryPort
  policy: PushSubscriptionPolicy
}

/** L'élève enregistre l'abonnement Web Push de son navigateur, rattaché à sa session courante, jamais à un identifiant du client. */
export class RegisterPushSubscription {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** endpoint, p256dh, auth : tels qu'envoyés, même forgés. Refus : forbidden, invalid ; rien n'est écrit. */
  async call(input: {
    actor: Actor | null
    sessionId: number | null
    endpoint: unknown
    p256dh: unknown
    auth: unknown
  }): Promise<Result<PushSubscription>> {
    const { actor, sessionId, endpoint, p256dh, auth } = input
    const { users, subscriptions, policy } = this.#deps
    const allowed = policy.call({ actor, user: await accountOf(users, actor) })
    if (!allowed.ok) return allowed
    if (!isEndpoint(endpoint) || !isKey(p256dh) || !isKey(auth)) {
      const valid = { endpoint: isEndpoint(endpoint), p256dh: isKey(p256dh), auth: isKey(auth) }
      return failure("invalid", Object.fromEntries(Object.entries(valid).flatMap(([name, ok]) => (ok ? [] : [[name, ["invalid"]]]))))
    }

    const { userId } = present(actor)
    const subscription = await subscriptions.register({ userId, sessionId, endpoint, p256dh, auth })
    await subscriptions.deleteOldestBeyond({ userId, limit: MAX_PER_USER })
    return success(subscription)
  }
}

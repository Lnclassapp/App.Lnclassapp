import { request } from "node:https"
import type { PushMessage } from "@lnclass/domain/communication/entities/push-message"
import type { PushSubscription } from "@lnclass/domain/communication/entities/push-subscription"
import type { PushAnswer, PushGatewayPort } from "@lnclass/domain/communication/ports/push-gateway-port"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { encrypt, getVapidHeaders } from "web-push"

/** 12 heures : au-delà, le service jette une notification qui n'a plus d'intérêt. */
const TTL = 43_200
const OPEN_TIMEOUT = 5_000
const READ_TIMEOUT = 10_000
/** RFC 8188 : un seul enregistrement, 4096 octets au plus. */
const MAX_BODY_BYTES = 4096

export type VapidKeys = { publicKey: string | null; privateKey: string | null; subject: string | null }
export type PushReply = { status: number; statusMessage: string }
export type PushTransport = (url: URL, options: { headers: Record<string, string>; body: Buffer }) => Promise<PushReply>
type Level = "info" | "warn" | "error"
type Outcome = { answer: "gone" | "retry"; level: Level; error: string; code?: number }

/**
 * Envoie une notification à un navigateur par Web Push (VAPID, ADR-0146). Tout échec de réseau ou de service est une réponse
 * du port ; seul un bug lève.
 */
export class WebPushGateway implements PushGatewayPort {
  readonly #vapidKeys: () => VapidKeys
  readonly #transport: PushTransport
  readonly #logger: Pick<Console, Level>

  /** vapidKeys est lu à chaque envoi : une clé posée après le démarrage est prise en compte. */
  constructor(options: { vapidKeys: () => VapidKeys; transport?: PushTransport; logger?: Pick<Console, Level> }) {
    this.#vapidKeys = options.vapidKeys
    this.#transport = options.transport ?? post
    this.#logger = options.logger ?? console
  }

  async deliver({ subscription, message }: { subscription: PushSubscription; message: PushMessage }): Promise<PushAnswer> {
    const { publicKey, privateKey, subject } = this.#vapidKeys()
    if (publicKey === null || privateKey === null || subject === null || [publicKey, privateKey, subject].some(isBlank))
      return "not_configured"

    const outcome = await this.#send(subscription, message, { publicKey, privateKey, subject })
    if (outcome === null) return "delivered"
    // Ni charge, ni clé, ni adresse entière : l'abonnement, l'erreur, le code HTTP et l'hôte du service.
    const host = /^https:\/\/([^/:?#]+)/.exec(subscription.endpoint)?.[1] ?? ""
    this.#logger[outcome.level](
      `[WebPushGateway] ${outcome.answer}: ${outcome.error} subscription=${subscription.id} code=${outcome.code ?? "-"} host=${host}`,
    )
    return outcome.answer
  }

  async #send(
    { endpoint, p256dh, auth }: PushSubscription,
    { title, body, url, tag }: PushMessage,
    vapid: { publicKey: string; privateKey: string; subject: string },
  ): Promise<Outcome | null> {
    // Une adresse illisible, enregistrée avant qu'on la refuse : l'abonnement est mort, les autres élèves reçoivent la leur.
    if (!URL.canParse(endpoint)) return { answer: "gone", level: "warn", error: "InvalidSubscriptionAddress" }
    const address = new URL(endpoint)
    const payload = attempt(() => encrypt(p256dh, auth, JSON.stringify({ title, body, url, tag }), "aes128gcm").cipherText)
    // Clés d'abonnement illisibles : cet abonnement ne marchera jamais.
    if (payload instanceof Error || payload.length > MAX_BODY_BYTES)
      return { answer: "gone", level: "warn", error: "InvalidSubscriptionKeys" }
    const signed = attempt(() => authorization(address.origin, vapid))
    // Nos propres clés sont mauvaises : jamais une raison de supprimer un abonnement.
    if (signed instanceof Error) return { answer: "retry", level: "warn", error: "ConfigurationError" }

    try {
      const headers = {
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "aes128gcm",
        "Content-Length": String(payload.length),
        TTL: String(TTL),
        Urgency: "normal",
        // RFC 8030 §5.4 : une nouvelle notification du même motif remplace celle qui attend.
        Topic: tag,
        Authorization: signed,
      }
      return verdict(await this.#transport(address, { headers, body: payload }))
    } catch (error) {
      const code = networkCode(error)
      if (code === null) throw error
      return { answer: "retry", level: "warn", error: code }
    }
  }
}

/** Une clé illisible rend son erreur ; un TypeError est un bug, qui ne doit supprimer aucun abonnement. */
function attempt<T>(block: () => T): T | Error {
  try {
    return block()
  } catch (error) {
    if (error instanceof Error && !(error instanceof TypeError)) return error
    throw error
  }
}

function authorization(
  origin: string,
  { publicKey, privateKey, subject }: { publicKey: string; privateKey: string; subject: string },
): string {
  // La gem Ruby écrit des « = » et omet les octets nuls de tête d'une clé privée ; web-push refuse les deux.
  const secret = Buffer.from(privateKey, "base64url").toString("hex").padStart(64, "0")
  const { Authorization } = getVapidHeaders(
    origin,
    subject,
    publicKey.replace(/=+$/, ""),
    Buffer.from(secret, "hex").toString("base64url"),
    "aes128gcm",
  )
  return Authorization
}

/** null : délivrée. */
function verdict({ status, statusMessage }: PushReply): Outcome | null {
  if (status >= 200 && status < 300) return null
  if (status === 410) return { answer: "gone", level: "info", error: "ExpiredSubscription", code: status }
  if (status === 404) return { answer: "gone", level: "info", error: "InvalidSubscription", code: status }
  // 401/403 : les clés VAPID sont suspectes, jamais un abonnement mort ; l'abonnement reste, l'équipe doit le voir.
  if (status === 401 || status === 403 || (status === 400 && statusMessage === "UnauthorizedRegistration"))
    return { answer: "retry", level: "error", error: "Unauthorized", code: status }
  if (status === 413) return { answer: "gone", level: "warn", error: "PayloadTooLarge", code: status }
  // 400 : requête refusée par le service, abonnement inutilisable ; toute autre réponse inattendue : à retenter.
  return { answer: status === 400 ? "gone" : "retry", level: "warn", error: "ResponseError", code: status }
}

/** Une erreur de socket, de DNS ou de TLS porte un code ; une erreur sans code, ou un TypeError, est un bug. */
const networkCode = (error: unknown): string | null =>
  error instanceof Error && !(error instanceof TypeError) && "code" in error && typeof error.code === "string" ? error.code : null

const post: PushTransport = (url, { headers, body }) =>
  new Promise((resolve, reject) => {
    const call = request(url, { method: "POST", headers, agent: false })
    let timer: NodeJS.Timeout
    const limit = (milliseconds: number, code: string): void => {
      clearTimeout(timer)
      timer = setTimeout(() => call.destroy(Object.assign(new Error("délai dépassé"), { code })), milliseconds)
    }
    limit(OPEN_TIMEOUT, "OPEN_TIMEOUT")
    call.on("socket", (socket) => {
      socket.once("connect", () => limit(OPEN_TIMEOUT, "TLS_TIMEOUT"))
      socket.once("secureConnect", () => limit(READ_TIMEOUT, "READ_TIMEOUT"))
    })
    call.on("response", (response) => {
      resolve({ status: response.statusCode ?? 0, statusMessage: response.statusMessage ?? "" })
      response.destroy()
    })
    call.on("error", reject)
    call.on("close", () => clearTimeout(timer))
    call.end(body)
  })

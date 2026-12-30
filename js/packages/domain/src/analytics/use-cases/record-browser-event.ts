import type { PushDeliveryRepositoryPort } from "../../communication/ports/push-delivery-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { Event } from "../entities/event.ts"
import type { EventLogPort } from "../ports/event-log-port.ts"

const NAMES = ["pwa_installed", "push_opened", "class_link_shared"] as const
const KINDS = ["classroom", "school"] as const
/** Canaux d'un geste du navigateur : la copie (par défaut) et l'ouverture du QR ; les autres canaux passent par le serveur. */
const CHANNELS = ["copy", "qr"] as const
/** Le lien de l'établissement (school) n'est partagé que par la direction ; l'enseignant ne partage que sa classe. */
const SHARER_KINDS: Readonly<Record<string, readonly string[]>> = { teacher: ["classroom"], school_admin: ["classroom", "school"] }
const PLATFORMS = ["android", "ios", "other"] as const
const MAX_DELIVERY_REF = 120

type Ports = { eventLog: EventLogPort; deliveries: Pick<PushDeliveryRepositoryPort, "findDelivered">; clock: Clock }

/** Tout vient du navigateur, donc rien n'est cru : seul un nom ou une valeur de liste fermée s'écrit. */
export type RecordBrowserEventInput = {
  actor: Actor | null
  name: unknown
  /** La clé d'envoi lue dans l'URL de la notification : elle n'écrit que si l'envoi est celui de l'acteur. */
  delivery?: unknown
  platform?: unknown
  visitorId?: string | null
  kind?: unknown
  channel?: unknown
}

/** Les faits que seul le navigateur connaît. Sans policy : n'écrit que sur le compte de l'acteur, ou sans compte. */
export class RecordBrowserEvent {
  static readonly NAMES = NAMES
  static readonly KINDS = KINDS
  static readonly CHANNELS = CHANNELS
  static readonly SHARER_KINDS = SHARER_KINDS
  static readonly PLATFORMS = PLATFORMS
  static readonly MAX_DELIVERY_REF = MAX_DELIVERY_REF

  readonly #eventLog: EventLogPort
  readonly #deliveries: Ports["deliveries"]
  readonly #clock: Clock

  constructor({ eventLog, deliveries, clock }: Ports) {
    this.#eventLog = eventLog
    this.#deliveries = deliveries
    this.#clock = clock
  }

  /** true : écrit ou déjà écrit ; false : rien à écrire, sans le dire au navigateur ; invalid : nom non autorisé. */
  async call(input: RecordBrowserEventInput): Promise<Result<boolean>> {
    switch (input.name) {
      case "pwa_installed":
        return success(await this.#installed(input))
      case "push_opened":
        return success(await this.#opened(input))
      case "class_link_shared":
        return success(await this.#shared(input))
      default:
        return failure("invalid")
    }
  }

  /** Sans compte, une fois par visiteur du cookie d'origine ; sans cookie lisible, rien : chaque appel anonyme serait une ligne de plus. */
  async #installed({ actor, platform, visitorId = null }: RecordBrowserEventInput): Promise<boolean> {
    if (!actor && visitorId === null) return false
    return this.#write(
      new Event({
        name: "pwa_installed",
        ...this.#account(actor),
        visitorId: actor ? null : visitorId,
        occurredAt: this.#clock.now(),
        dedupKey: actor ? `install:${actor.userId}` : `install:v:${visitorId}`,
        properties: { platform: PLATFORMS.find((known) => known === platform) ?? "other" },
      }),
    )
  }

  /** ADR-0154 §4.1 : la copie du lien ou l'ouverture du QR, par un enseignant ou une direction. */
  async #shared({ actor, ...input }: RecordBrowserEventInput): Promise<boolean> {
    const channel = CHANNELS.find((known) => known === (input.channel ?? "copy"))
    const kind = KINDS.find((known) => known === input.kind)
    if (!actor || !channel || !kind || !SHARER_KINDS[actor.role]?.includes(kind)) return false
    const { userId, role, schoolId } = actor
    return this.#write(Event.linkShared({ userId, role, schoolId, kind, channel, at: this.#clock.now() }))
  }

  async #opened({ actor, delivery }: RecordBrowserEventInput): Promise<boolean> {
    if (!actor || typeof delivery !== "string" || delivery === "" || [...delivery].length > MAX_DELIVERY_REF) return false
    const sent = await this.#deliveries.findDelivered({ userId: actor.userId, objectKey: delivery })
    if (!sent) return false
    return this.#write(
      new Event({
        name: "push_opened",
        ...this.#account(actor),
        occurredAt: this.#clock.now(),
        dedupKey: `pushopen:${sent.id}`,
        properties: { motive: sent.motive },
      }),
    )
  }

  #account(actor: Actor | null) {
    return { userId: actor?.userId ?? null, role: actor?.role ?? null, schoolId: actor?.schoolId ?? null }
  }

  /** Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, le geste continue. */
  async #write(event: Event): Promise<true> {
    await this.#eventLog.record({ event })
    return true
  }
}

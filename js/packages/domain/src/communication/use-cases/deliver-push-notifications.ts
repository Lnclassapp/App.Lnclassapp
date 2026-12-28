import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { PushCandidate } from "../entities/push-candidate.ts"
import { PushMessage, type Translate } from "../entities/push-message.ts"
import { PushMotive } from "../entities/push-motive.ts"
import type { PushSubscription } from "../entities/push-subscription.ts"
import { ReminderHours } from "../entities/reminder-hours.ts"
import type { ErrorReporterPort } from "../ports/error-reporter-port.ts"
import type { LoggerPort } from "../ports/logger-port.ts"
import type { PushCandidatesPort } from "../ports/push-candidates-port.ts"
import type { PushDeliveryRepositoryPort, PushDeliveryStatus } from "../ports/push-delivery-repository-port.ts"
import type { PushAnswer, PushGatewayPort } from "../ports/push-gateway-port.ts"
import type { PushMotiveSettingRepositoryPort } from "../ports/push-motive-setting-repository-port.ts"
import type { PushPreferenceRepositoryPort } from "../ports/push-preference-repository-port.ts"
import type { PushSubscriptionRepositoryPort } from "../ports/push-subscription-repository-port.ts"
import { present } from "./present.ts"

/** Au troisième échec passager d'un navigateur, l'envoi est abandonné (failed). */
const MAX_FAILURES = 3
/** Plafond de notifications reçues par un élève sur un jour d'Abidjan (= jour UTC). */
const DAILY_LIMIT = 10
/** Du plus significatif au moins significatif quand plusieurs navigateurs répondent différemment. */
const STATUS_ORDER: readonly PushDeliveryStatus[] = ["delivered", "retry", "failed", "not_configured", "gone"]

type Dependencies = {
  candidates: PushCandidatesPort
  subscriptions: PushSubscriptionRepositoryPort
  preferences: PushPreferenceRepositoryPort
  deliveries: PushDeliveryRepositoryPort
  gateway: PushGatewayPort
  clock: Clock
  /** L'interrupteur PUSH_DELIVERY_ENABLED, au-dessus de toutes les règles. */
  deliveryEnabled: boolean
  settings: PushMotiveSettingRepositoryPort
  eventLog: EventLogPort
  reporter: ErrorReporterPort
  logger: LoggerPort
  /** Les textes des notifications (I18n de Rails). */
  translate: Translate
}

/** Le nombre d'élèves traités par statut noté. */
export type PushTally = Readonly<Partial<Record<PushDeliveryStatus, number>>>

const overall = (statuses: readonly PushDeliveryStatus[]): PushDeliveryStatus | null =>
  STATUS_ORDER.find((status) => statuses.includes(status)) ?? statuses[0] ?? null

/** Le plus urgent ; à égalité, le premier lu. */
const mostUrgent = (candidates: readonly PushCandidate[]): PushCandidate | null =>
  candidates.reduce<PushCandidate | null>((best, it) => (best === null || it.priority < best.priority ? it : best), null)

/** CGI.escape de Ruby. */
const cgiEscape = (text: string): string =>
  encodeURIComponent(text)
    .replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, "+")

/**
 * L'URL ouverte par un toucher porte la clé d'envoi : le clic la rend au journal, qui vérifie qu'elle est celle de l'élève.
 * Une clé d'objet est un identifiant d'objet, jamais un nom ni un numéro ; l'ancre éventuelle reste en dernier.
 */
function withSendKey(url: string, objectKey: string): string {
  const hash = url.indexOf("#")
  const [path, anchor] = hash < 0 ? [url, ""] : [url.slice(0, hash), url.slice(hash)]
  return `${path}${path.includes("?") ? "&" : "?"}push=${cgiEscape(objectKey)}${anchor}`
}

/**
 * Un passage d'envoi : motifs cochés seulement, événements à toute heure, rappels de 6 h à 21 h (Abidjan), un motif par élève
 * (le plus urgent), dix par jour, pas de doublon. Un job : ni acteur ni policy.
 */
export class DeliverPushNotifications {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Vide si aucun motif n'est ouvert. */
  async call(): Promise<Result<PushTally>> {
    const now = this.#deps.clock.now()
    const open = await this.#openMotives(now)
    if (open.size === 0) return success({})

    const ready = new Map<number, PushCandidate[]>()
    for (const candidate of await this.#deps.candidates.for({ now })) {
      if (candidate.isExpired(now) || !open.has(candidate.motive)) continue
      ready.set(candidate.userId, [...(ready.get(candidate.userId) ?? []), candidate])
    }
    const tally: Partial<Record<PushDeliveryStatus, number>> = {}
    for (const [userId, candidates] of ready) {
      const status = await this.#deliverToSafely(userId, candidates, now)
      if (status !== null) tally[status] = (tally[status] ?? 0) + 1
    }
    return success(tally)
  }

  /** L'annonce demande aussi « Prévenir les élèves » à sa publication : la requête des candidats ne lit que celles-là. */
  async #openMotives(now: Date): Promise<ReadonlySet<string>> {
    const reminders = ReminderHours.isOpen(now)
    return new Set([...(await this.#deps.settings.automaticMotives())].filter((motive) => reminders || PushMotive.isEvent(motive)))
  }

  /** Un élève dont le dépôt échoue ne bloque pas les suivants : l'erreur est signalée, le passage continue. */
  async #deliverToSafely(userId: number, candidates: readonly PushCandidate[], now: Date): Promise<PushDeliveryStatus | null> {
    try {
      return await this.#deliverTo(userId, candidates, now)
    } catch (error) {
      const { motive } = present(mostUrgent(candidates))
      this.#deps.reporter.report(error, { handled: true, context: { user_id: userId, motive } })
      return null
    }
  }

  /** → le statut noté, ou null si rien n'a été fait pour cet élève. */
  async #deliverTo(userId: number, candidates: readonly PushCandidate[], now: Date): Promise<PushDeliveryStatus | null> {
    const { preferences, deliveries } = this.#deps
    if (await preferences.isTurnedOff({ userId })) return null
    if ((await deliveries.sentCount({ userId, onDate: toCalendarDate(now) })) >= DAILY_LIMIT) return null

    const candidate = await this.#nextCandidate(userId, candidates)
    if (candidate === null) return null

    const subscriptions = await this.#deps.subscriptions.forUser({ userId })
    if (subscriptions.length === 0) return null

    // Le motif est relu juste avant l'envoi, pour ce seul élève ; devenu faux depuis la sélection, rien ne part.
    const reread = await this.#deps.candidates.for({ now, userIds: [userId] })
    const confirmed = reread.find((it) => it.objectKey === candidate.objectKey && !it.isExpired(now))
    return confirmed === undefined ? null : this.#sendAndRecord(userId, confirmed, subscriptions, now)
  }

  /** Le plus urgent des motifs pas encore envoyés : un motif déjà parti ne bloque pas les suivants. */
  async #nextCandidate(userId: number, candidates: readonly PushCandidate[]): Promise<PushCandidate | null> {
    const waiting: PushCandidate[] = []
    for (const candidate of candidates) {
      const { motive, objectKey } = candidate
      if (!(await this.#deps.deliveries.isSent({ userId, motive, objectKey }))) waiting.push(candidate)
    }
    return mostUrgent(waiting)
  }

  /** L'envoi est noté même si une écriture échoue après un envoi parti (finally) : sinon l'élève le recevrait de nouveau. */
  async #sendAndRecord(
    userId: number,
    candidate: PushCandidate,
    subscriptions: readonly PushSubscription[],
    now: Date,
  ): Promise<PushDeliveryStatus | null> {
    const statuses: PushDeliveryStatus[] = []
    try {
      if (this.#deps.deliveryEnabled) await this.#push(subscriptions, candidate, now, statuses)
      else statuses.push("disabled")
    } finally {
      await this.#write(userId, candidate, statuses, now)
    }
    const status = overall(statuses)
    if (status === "delivered") await this.#journalSent(userId, candidate, now)
    return status
  }

  async #push(subscriptions: readonly PushSubscription[], candidate: PushCandidate, now: Date, statuses: PushDeliveryStatus[]) {
    const template = PushMessage.for(candidate, this.#deps.translate)
    const message = template.with({ url: withSendKey(template.url, candidate.objectKey) })
    for (const subscription of subscriptions) {
      await this.#settle(subscription, await this.#deps.gateway.deliver({ subscription, message }), now, statuses)
    }
  }

  /** Le statut est noté AVANT l'écriture qui suit la réponse : si elle échoue, l'envoi parti est quand même consigné. */
  async #settle({ id }: PushSubscription, answer: PushAnswer, now: Date, statuses: PushDeliveryStatus[]): Promise<void> {
    const { subscriptions } = this.#deps
    switch (answer) {
      case "delivered":
        statuses.push("delivered")
        await subscriptions.recordSuccess({ id: present(id), at: now })
        break
      case "gone":
        statuses.push("gone")
        await subscriptions.delete({ id: present(id) })
        break
      case "retry":
        statuses.push(await this.#failureStatus(present(id)))
        break
      case "not_configured":
        statuses.push("not_configured")
        break
      default:
        throw new TypeError(`réponse de la passerelle inconnue : ${String(answer)}`)
    }
  }

  /** Au troisième échec l'envoi est abandonné et le compteur repart de zéro : le motif suivant a ses 3 essais. */
  async #failureStatus(id: number): Promise<PushDeliveryStatus> {
    if ((await this.#deps.subscriptions.recordFailure({ id })) < MAX_FAILURES) return "retry"

    await this.#deps.subscriptions.resetFailures({ id })
    return "failed"
  }

  async #write(userId: number, candidate: PushCandidate, statuses: readonly PushDeliveryStatus[], at: Date): Promise<void> {
    const status = overall(statuses)
    if (status === null) return

    const { motive, objectKey } = candidate
    const recorded = await this.#deps.deliveries.record({ userId, motive, objectKey, status, at })
    if (!recorded && status === "delivered") {
      this.#deps.logger.warn(`[DeliverPushNotifications] delivery already recorded after a sent push: user ${userId}, motive ${motive}`)
    }
  }

  /** push_sent sous la clé de l'envoi noté. Le journal ne fait jamais échouer un passage : l'envoi est déjà noté. */
  async #journalSent(userId: number, { motive, objectKey }: PushCandidate, now: Date): Promise<void> {
    try {
      const sent = await this.#deps.deliveries.findDelivered({ userId, objectKey })
      if (sent === null) return

      await this.#deps.eventLog.record({
        event: new Event({
          name: "push_sent",
          userId,
          role: "student",
          occurredAt: now,
          properties: { motive },
          dedupKey: `push:${sent.id}`,
        }),
      })
    } catch (error) {
      this.#deps.reporter.report(error, { handled: true, context: { user_id: userId, motive } })
    }
  }
}

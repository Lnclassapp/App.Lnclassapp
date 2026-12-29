import { createHash, randomUUID } from "node:crypto"
import { Event, type EventName, type EventProperties } from "@lnclass/domain/analytics/entities/event"
import { Source } from "@lnclass/domain/analytics/entities/source"
import type { RevisionCampaign } from "@lnclass/domain/catalog/entities/revision-campaign"
import { type Json, type JsonObject, messageVerifier } from "@lnclass/rails-compat"
import { z } from "zod"
import { keys } from "#server/config.ts"
import { isPrefetch } from "#server/http/client.ts"
import type { AppContext } from "#server/http/env.ts"
import {
  arrivalCampaign,
  arrivalSource,
  askedSource,
  campaignCode,
  isRobot,
  registrationOrigin,
  trackedVisitor,
  VISIT_WINDOW_MS,
} from "#server/http/growth.ts"
import { HOUR_MS, MINUTE_MS } from "#server/http/rate-limit.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"

const MAX_TOKEN_BYTES = 2048
const KEPT = 5
const SESSION_KEY = "revision_journeys"

/** Une visite d'une fiche, telle que Rails la garde en session et dans ses jetons : mêmes noms, relue par les deux. */
const Journey = z.object({
  campaign_id: z.string(),
  notion_id: z.number().exactOptional(),
  source: z.enum(Source.ALL),
  campaign: z.string().exactOptional(),
  publication: z.string().exactOptional(),
  journey_id: z.string(),
  window: z.number(),
  visitor_id: z.string(),
})
export type Journey = z.infer<typeof Journey>
/** Un jeton d'essai porte en plus l'identifiant de la tentative. */
const Attempt = Journey.extend({ attempt_id: z.string() })
export type Attempt = z.infer<typeof Attempt>

const readableVisitor = (c: AppContext): string | null => registrationOrigin(c)?.visitorId ?? null
const currentWindow = (): number => Math.floor(Date.now() / VISIT_WINDOW_MS)

/** Range l'entrée d'une campagne en dernier ; la session ne garde que les cinq plus récentes. */
export function keepLast(c: AppContext, key: string, publicId: string, value: Json): void {
  const { [publicId]: _replaced, ...others } = entriesOf(c, key)
  c.var.cookies.session.set(key, Object.fromEntries([...Object.entries(others), [publicId, value] as const].slice(-KEPT)))
}
/** Les entrées d'une clé de session, par campagne. */
export function entriesOf(c: AppContext, key: string): JsonObject {
  const entries = c.var.cookies.session.get(key)
  return typeof entries === "object" && entries !== null && !Array.isArray(entries) ? entries : {}
}

/** Le parcours ouvert ou poursuivi par cette lecture ; null si elle ne se mesure pas. */
export async function openJourney(c: AppContext, campaign: RevisionCampaign): Promise<Journey | null> {
  const visitor = await trackedVisitor(c)
  return visitor === null ? null : remember(c, campaign, visitor)
}

/** Un clic se rattache au parcours déjà ouvert, sinon en ouvre un ; null s'il ne se mesure pas. */
export async function clickedJourney(c: AppContext, campaign: RevisionCampaign): Promise<Journey | null> {
  const visitor = await trackedVisitor(c)
  return visitor === null ? null : (storedJourney(c, campaign) ?? remember(c, campaign, visitor))
}

function remember(c: AppContext, { publicId, essentialId }: RevisionCampaign, visitor: string): Journey {
  const previous = storedJourney(c, { publicId })
  const window = currentWindow()
  const campaign = arrivalCampaign(c)
  const publication = campaignCode(c.req.query("utm_content"))
  if (previous?.window === window && askedSource(c) === undefined && campaign === null && publication === null) return previous

  const source = arrivalSource(c)
  const key = JSON.stringify([visitor, window, publicId, source, campaign, publication])
  const journey: Journey = {
    campaign_id: publicId,
    ...(essentialId !== null && { notion_id: essentialId }),
    source,
    ...(campaign !== null && { campaign }),
    ...(publication !== null && { publication }),
    journey_id: createHash("sha256").update(key).digest("hex").slice(0, 32),
    window,
    visitor_id: visitor,
  }
  keepLast(c, SESSION_KEY, publicId, journey)
  return journey
}

/** Le parcours gardé en session, s'il est au même visiteur et date de la fenêtre en cours ou de la précédente. */
export function storedJourney(c: AppContext, { publicId }: Pick<RevisionCampaign, "publicId">): Journey | null {
  const { data } = Journey.safeParse(entriesOf(c, SESSION_KEY)[publicId])
  return data && data.visitor_id === readableVisitor(c) && data.window >= currentWindow() - 1 ? data : null
}

/** Le parcours de la dernière demande d'impression, écrit par `keepPrintJourney`. */
export const printJourney = (c: AppContext): Journey | null =>
  Journey.safeParse(c.var.cookies.session.get("revision_print_journey")).data ?? null
export const keepPrintJourney = (c: AppContext, journey: Journey | null): void =>
  c.var.cookies.session.set("revision_print_journey", journey)

const verifier = () => messageVerifier(keys().generateKey("revision_attempt"))
const expiresIn = (duration: number): Date => new Date(Date.now() + duration)

/** Un nouvel essai du même parcours. */
export const attemptToken = (journey: Journey): string =>
  verifier().generate(
    { ...Journey.parse(journey), attempt_id: randomUUID() },
    { purpose: "revision_attempt", expiresAt: expiresIn(HOUR_MS) },
  )
/** Le droit de demander la fiche imprimable, sans l'essai. */
export const contactToken = (journey: Journey): string =>
  verifier().generate(Journey.parse(journey), { purpose: "revision_contact", expiresAt: expiresIn(30 * MINUTE_MS) })

/** null pour un jeton altéré, périmé, d'un autre visiteur ou d'une autre campagne. */
export const readAttempt = (c: AppContext, campaign: RevisionCampaign, token: unknown): Attempt | null =>
  owned(c, campaign, Attempt.safeParse(read(token, "revision_attempt")).data)
export const readContact = (c: AppContext, campaign: RevisionCampaign, token: unknown): Journey | null =>
  owned(c, campaign, Journey.safeParse(read(token, "revision_contact")).data)

const read = (token: unknown, purpose: string) =>
  typeof token === "string" && Buffer.byteLength(token) <= MAX_TOKEN_BYTES ? verifier().verified(token, purpose) : null
const owned = <T extends Journey>(c: AppContext, { publicId }: RevisionCampaign, journey: T | undefined): T | null =>
  journey && journey.visitor_id === readableVisitor(c) && journey.campaign_id === publicId ? journey : null

/** Une page préchargée ou lue par un robot n'est pas une étape du parcours. */
export const isUnmeasured = (c: AppContext): boolean => isPrefetch(c) || isRobot(c)

/** Écrit un fait du parcours, une seule fois par clé ; ce que dit le parcours passe avant extra. */
export async function recordRevisionEvent(name: EventName, journey: Journey, dedupKey: string, extra: EventProperties = {}): Promise<void> {
  const { visitor_id: visitorId, window: _window, ...properties } = journey
  await new EventLogRepository().record({
    event: new Event({ name, visitorId, occurredAt: new Date(), dedupKey, properties: { ...extra, ...properties } }),
  })
}

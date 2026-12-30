import { createHash, randomUUID } from "node:crypto"
import { Event, type EventName, type EventProperties } from "@lnclass/domain/analytics/entities/event"
import { Source } from "@lnclass/domain/analytics/entities/source"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { clientIp, isPrefetch, userAgent } from "./client.ts"
import type { AppContext } from "./env.ts"
import { isWithin, MINUTE_MS } from "./rate-limit.ts"

const ORIGIN_COOKIE = "lnc_origin"
const ORIGIN_TTL_MS = 400 * 86_400_000 // plafond de Chrome
export const VISIT_WINDOW_MS = 30 * MINUTE_MS
const VISIT_LIMIT = { to: 60, withinMs: MINUTE_MS, scope: "growth/visit_landed", name: "visit_landed" }
const CAMPAIGN = /^[a-z0-9_-]{1,64}$/
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ROBOT_AGENT =
  /(?<!cu)bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp\/|headless|lighthouse|monitor|uptime|curl\/|wget|python-requests|httpclient/i

/** Le contenu du cookie de Rails : visiteur, source, campagne, premier jour. Aucune donnée personnelle. */
type Origin = { v: string; s: Source; c: string | null; t: string }

/** Un robot déclaré par son agent (aperçu de lien, moteur, supervision). */
export const isRobot = (c: AppContext): boolean => ROBOT_AGENT.test(userAgent(c))
const isTrackable = (c: AppContext): boolean =>
  c.req.method === "GET" && !isPrefetch(c) && !isRobot(c) && c.var.session === null && !c.env?.page?.throttled

/** Date.parse accepte le 31 février : le jour relu doit être celui qui est écrit. */
const isDay = (raw: unknown): raw is string => {
  const at = typeof raw === "string" && ISO_DATE.test(raw) ? new Date(`${raw}T00:00:00Z`) : null
  return at !== null && !Number.isNaN(at.getTime()) && at.toISOString().startsWith(String(raw))
}

/** Un cookie d'une autre forme (ancien, ou d'une autre version) compte comme absent. */
function readOrigin(c: AppContext): Origin | null {
  const value = c.var.cookies.signed(ORIGIN_COOKIE)
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null
  const { v, s, c: campaign = null, t } = value
  const source = Source.ALL.find((known) => known === s)
  if (typeof v !== "string" || !UUID.test(v) || !source || !isDay(t)) return null
  if (campaign !== null && !(typeof campaign === "string" && CAMPAIGN.test(campaign))) return null
  return { v, s: source, c: campaign, t }
}

/** Une étiquette de l'adresse : répétée, la dernière compte ; une liste (utm_source[]) est envoyée mais n'est pas un texte. */
function sent(c: AppContext, name: string): string | readonly string[] | undefined {
  const queries = c.req.queries()
  const list = Object.keys(queries).find((key) => key.startsWith(`${name}[`))
  return queries[name]?.at(-1) ?? (list && queries[list])
}
/** Le nom de source écrit dans l'adresse, tel quel. */
export const askedSource = (c: AppContext): string | readonly string[] | undefined => sent(c, "utm_source") ?? sent(c, "src")
/** Un identifiant de campagne ou de publication ; null s'il manque ou s'il est mal formé. */
export const campaignCode = (raw: unknown): string | null => (typeof raw === "string" && CAMPAIGN.test(raw) ? raw : null)
export const arrivalSource = (c: AppContext): Source => Source.normalize(askedSource(c))
export const arrivalCampaign = (c: AppContext): string | null => campaignCode(sent(c, "utm_campaign"))
/** La publication d'où vient le visiteur ; null si elle manque ou si elle est mal formée. */
export const arrivalPublication = (c: AppContext): string | null => campaignCode(sent(c, "utm_content"))
const freshOrigin = (c: AppContext): Origin => ({
  v: randomUUID(),
  s: arrivalSource(c),
  c: arrivalCampaign(c),
  t: toCalendarDate(new Date()),
})

type Fact = { name: EventName; dedupKey: string; properties: EventProperties }
const record = (origin: Origin, fact: Fact): Promise<boolean> =>
  new EventLogRepository().record({
    event: new Event({ ...fact, visitorId: origin.v, occurredAt: new Date() }),
  })

type Arrival = { readonly throttled: boolean; readonly landed: (page: string | null) => Promise<void> }

export const NO_ARRIVAL: Arrival = { throttled: false, landed: async () => {} }

/** Le visiteur, reconnu ou nouveau : son cookie est prolongé et sa visite comptée. */
async function welcome(c: AppContext): Promise<{ origin: Origin; throttled: boolean }> {
  const origin = readOrigin(c) ?? freshOrigin(c)
  c.var.cookies.setSigned(ORIGIN_COOKIE, origin, { expires: new Date(Date.now() + ORIGIN_TTL_MS) })
  return { origin, throttled: !(await isWithin(VISIT_LIMIT, clientIp(c))) }
}

/** Une fiche de campagne écrit elle-même sa visite, avec son parcours : la compter ici la doublerait. */
const countsItself = (page: string | null): boolean => page?.startsWith("catalog/revision_campaigns#") ?? false

/** Avant une page HTML : pose ou prolonge le cookie d'origine d'un visiteur ; landed écrit la visite quand la page a réussi. */
export async function arrive(c: AppContext): Promise<Arrival> {
  if (!isTrackable(c)) return NO_ARRIVAL
  const { origin, throttled } = await welcome(c)
  return {
    throttled,
    async landed(page) {
      if (throttled || countsItself(page)) return
      const dedupKey = `visit:${origin.v}:${Math.floor(Date.now() / VISIT_WINDOW_MS)}`
      await record(origin, { name: "visit_landed", dedupKey, properties: { source: arrivalSource(c), campaign: arrivalCampaign(c), page } })
    },
  }
}

/**
 * L'identifiant du visiteur, pour une API qui mesure sa propre lecture ; null si elle ne se mesure pas (robot, connecté, page préchargée,
 * trop de visites). La page qui l'appelle a déjà posé le cookie et compté la visite.
 */
export async function trackedVisitor(c: AppContext): Promise<string | null> {
  if (!isTrackable(c)) return null
  if (c.env?.page) return readOrigin(c)?.v ?? null
  const { origin, throttled } = await welcome(c)
  return throttled ? null : origin.v
}

/** registration_origin : d'où vient ce visiteur, pour l'inscription ; null sans cookie lisible. */
export function registrationOrigin(c: AppContext): { source: Source; campaign: string | null; visitorId: string; seenAt: Date } | null {
  const origin = readOrigin(c)
  return origin && { source: origin.s, campaign: origin.c, visitorId: origin.v, seenAt: new Date(`${origin.t}T00:00:00Z`) }
}

/** Le formulaire d'inscription vient de s'ouvrir : un fait par visiteur, rôle et jour. Dans la lecture (GET) de l'écran. */
export async function recordSignupStarted(c: AppContext, { role, flow }: { role: string; flow: string }): Promise<void> {
  const origin = isTrackable(c) ? readOrigin(c) : null
  if (!origin) return
  const dedupKey = `visitor:${origin.v}:${role}:${toCalendarDate(new Date())}`
  await record(origin, { name: "signup_started", dedupKey, properties: { source: origin.s, flow } })
}

/** Un lien d'invitation vient de s'ouvrir : le jeton n'est gardé que par une empreinte. */
export async function recordInviteOpened(c: AppContext, { kind, token }: { kind: string; token: string }): Promise<void> {
  const origin = isTrackable(c) ? readOrigin(c) : null
  if (!origin) return
  const digest = createHash("sha256").update(token).digest("hex").slice(0, 12)
  await record(origin, { name: "invite_opened", dedupKey: `invite:${origin.v}:${digest}`, properties: { kind } })
}

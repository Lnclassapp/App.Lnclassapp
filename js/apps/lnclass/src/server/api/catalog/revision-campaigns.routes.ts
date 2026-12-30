import { type Check, PracticeGrading } from "@lnclass/domain/catalog/entities/practice-grading"
import type { RevisionCampaign } from "@lnclass/domain/catalog/entities/revision-campaign"
import { RevisionShortPath } from "@lnclass/domain/catalog/entities/revision-short-path"
import { isBlank, toText } from "@lnclass/domain/catalog/entities/ruby-text"
import { ResolveRevisionCampaign } from "@lnclass/domain/catalog/use-cases/resolve-revision-campaign"
import { Contact } from "@lnclass/domain/identity/entities/contact"
import { z } from "zod"
import type { PracticeChecked, PracticeRefused } from "#contracts/catalog/practice-checks.ts"
import {
  type RevisionCampaignModel,
  RevisionCheckBody,
  RevisionContactBody,
  type RevisionPrintModel,
  RevisionStartBody,
} from "#contracts/catalog/revision-campaigns.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import { baseUrl, clientIp } from "#server/http/client.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { arrivalCampaign, arrivalSource } from "#server/http/growth.ts"
import { open } from "#server/http/guards.ts"
import { HOUR_MS, isWithin, MINUTE_MS } from "#server/http/rate-limit.ts"
import { notFound, sendErrors, tooManyRequests } from "#server/http/responses.ts"
import { type GuestNotion, GuestNotionQuery } from "#server/infrastructure/catalog/queries/guest-notion-query.ts"
import { RevisionSheetQuery } from "#server/infrastructure/catalog/queries/revision-sheet-query.ts"
import { RevisionShortPathConstraint } from "#server/infrastructure/catalog/queries/revision-short-path-constraint.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { RevisionCampaignContactRepository } from "#server/infrastructure/catalog/repositories/revision-campaign-contact-repository.ts"
import { RevisionCampaignRepository } from "#server/infrastructure/catalog/repositories/revision-campaign-repository.ts"
import { practiceResponses } from "./practice-responses.ts"
import {
  attemptToken,
  contactToken,
  entriesOf,
  isUnmeasured,
  keepLast,
  keepPrintJourney,
  openJourney,
  printJourney,
  readAttempt,
  readContact,
  recordRevisionEvent,
  storedJourney,
} from "./revision-journey.ts"
import { checkModel, practiceModel, revisionModel } from "./revision-model.ts"

const SCOPE = "catalog/revision_campaigns"
const CHECKS = { to: 30, withinMs: MINUTE_MS, scope: SCOPE, name: "checks" }
const CONTACTS = { to: 5, withinMs: HOUR_MS, scope: SCOPE, name: "contacts" }
const STARTS = { to: 60, withinMs: MINUTE_MS, scope: SCOPE, name: "starts" }
const CONTACT_TEXTS = "catalog.revision_campaigns.contact"
const MAX_PHONE = 24
const GRANTS = "revision_campaign_grants"
const GRANT_MS = 30 * MINUTE_MS

type Opened = GuestNotion & { campaign: RevisionCampaign }
type Handler = (c: AppContext, opened: Opened) => Promise<Response>

/** La campagne se relit à chaque accès et avant les limites : fermée, ou sa notion retirée, elle est introuvable. */
const opened =
  (answer: Handler) =>
  async (c: AppContext): Promise<Response> => {
    const found = await new ResolveRevisionCampaign({ campaigns: new RevisionCampaignRepository() }).call({
      shortPath: c.req.param("short_path") ?? null,
    })
    const notion = found.ok ? await new GuestNotionQuery().call(found.value) : null
    if (!found.ok || !notion) return notFound(c)
    c.header("Cache-Control", "no-store")
    return answer(c, { ...notion, campaign: found.value })
  }

const sheetOf = async ({ courseSlug, campaign }: Opened) =>
  (await new RevisionSheetQuery().call({ courseSlug, actor: null, essentialId: campaign.essentialId })).sheet
const practiceOf = async ({ courseSlug, notionSlug }: Opened) => {
  const notion = await new EssentialRepository().practiceFor({ courseSlug, notionSlug, statuses: ["published"] })
  return notion?.isReadableChainPublished ? notion : null
}

const show: Handler = async (c, given) => {
  const { campaign } = given
  const sheet = await sheetOf(given)
  const journey = await openJourney(c, campaign)
  if (journey) {
    await recordRevisionEvent("revision_sheet_opened", journey, `sheet:${journey.journey_id}`)
    const visit = { source: arrivalSource(c), campaign: arrivalCampaign(c), page: `${SCOPE}#show` }
    await recordRevisionEvent("visit_landed", journey, `visit:r:${journey.journey_id}`, visit)
  }
  return c.json<RevisionCampaignModel>({
    shortPath: campaign.shortPath,
    notionName: campaign.notionName,
    courseName: campaign.courseName,
    levelName: campaign.levelName,
    sheet: revisionModel({ sheet, cut: null }),
    revisionAttempt: journey && attemptToken(journey),
  })
}

/** Le premier geste dans l'entraînement ; un jeton absent ou refusé n'est pas compté. */
const start: Handler = async (c, { campaign }) => {
  if (!(await isWithin(STARTS, clientIp(c)))) return tooManyRequests(c)
  const attempt = readAttempt(c, campaign, (await readJson(c, RevisionStartBody)).revision_attempt)
  if (attempt) await recordRevisionEvent("notion_practice_started", attempt, attempt.attempt_id)
  return c.body(null, 204)
}

const check: Handler = async (c, given) => {
  if (!(await isWithin(CHECKS, clientIp(c)))) return refuseCheck(c, given)
  const { campaign } = given
  const { digest, answers, revision_attempt } = await readJson(c, RevisionCheckBody)
  const notion = await practiceOf(given)
  if (!notion) return notFound(c)

  const responses = practiceResponses(answers)
  const result = new PracticeGrading().call({ notion, digest: toText(digest), responses })
  if (!result.ok) return refuse(c, given, { state: "changed", check: null, attempt: null, contact: null })

  markGrant(c, campaign, "practice", notion.practice.digest)
  const attempt = readAttempt(c, campaign, revision_attempt)
  if (attempt && isAnswered(result.value, responses)) {
    await recordRevisionEvent("notion_practice_started", attempt, attempt.attempt_id)
    await recordRevisionEvent("notion_practice_completed", attempt, attempt.attempt_id)
  }
  if (!(await sheetOf(given))?.notions[0]?.practice) return notFound(c)
  return c.json<PracticeChecked>({
    state: "checked",
    check: checkModel(result.value),
    revisionAttempt: attempt && attemptToken(attempt),
    revisionContact: attempt && contactToken(attempt),
  })
}

const isAnswered = ({ questions }: Check, responses: ReturnType<typeof practiceResponses>): boolean =>
  questions.some(
    ({ verdicts, kindName, number }) =>
      verdicts.some((verdict) => verdict !== "blank") || (kindName === "written" && !isBlank(responses[String(number - 1)]?.text ?? null)),
  )

/** Trop d'essais : le corrigé déjà débloqué se relit, sans juger la nouvelle saisie. Celui d'une version modifiée reste masqué. */
const refuseCheck: Handler = async (c, given) => {
  const { revision_attempt } = await readJson(c, RevisionCheckBody)
  const notion = await practiceOf(given)
  if (!notion) return notFound(c)
  const unlocked = validGrant(c, given.campaign, "practice") === notion.practice.digest
  const attempt = readAttempt(c, given.campaign, revision_attempt)
  return refuse(c, given, {
    state: "rate_limited",
    check: unlocked ? new PracticeGrading().correction({ notion }) : null,
    attempt: attempt && String(revision_attempt),
    contact: attempt && unlocked ? contactToken(attempt) : null,
  })
}

type Refusal = { state: "changed" | "rate_limited"; check: Check | null; attempt: string | null; contact: string | null }
async function refuse(c: AppContext, given: Opened, { state, check: corrected, attempt, contact: asked }: Refusal): Promise<Response> {
  const practice = (await sheetOf(given))?.notions[0]?.practice
  if (!practice) return notFound(c)
  const message = state === "changed" ? t("catalog.revision_sheets.practice.changed") : t(`${CONTACT_TEXTS}.too_many`)
  return c.json<PracticeRefused>(
    {
      state,
      errors: { base: [message] },
      check: corrected && checkModel(corrected),
      practice: practiceModel(practice),
      revisionAttempt: attempt,
      revisionContact: asked,
    },
    state === "changed" ? 409 : 429,
  )
}

/** Un numéro contre la fiche imprimable ; un numéro déjà laissé pour cette campagne n'est pas réécrit. */
const contact: Handler = async (c, { campaign }) => {
  const allowed = await isWithin(CONTACTS, clientIp(c))
  const digest = validGrant(c, campaign, "practice")
  if (digest === null) return notFound(c)
  if (!allowed) return sendErrors(c, { phone: [t(`${CONTACT_TEXTS}.too_many`)] }, 429)

  const { phone: raw, revision_contact } = await readJson(c, RevisionContactBody)
  const phone = typeof raw === "string" && [...raw].length <= MAX_PHONE ? Contact.normalize(raw) : null
  if (phone === null) return sendErrors(c, { phone: [t(`${CONTACT_TEXTS}.invalid`)] })

  await new RevisionCampaignContactRepository().add({ campaignId: campaign.id, phone })
  markGrant(c, campaign, "print", digest)
  const journey = readContact(c, campaign, revision_contact) ?? storedJourney(c, campaign)
  keepPrintJourney(c, journey)
  if (journey) await recordRevisionEvent("revision_contact_submitted", journey, journey.journey_id)
  return c.json({})
}

/** Une étape du parcours, pas une nouvelle arrivée : aucune visite n'est écrite. */
const print: Handler = async (c, given) => {
  const { campaign } = given
  if (validGrant(c, campaign, "print") === null) return notFound(c)
  const sheet = revisionModel({ sheet: await sheetOf(given), cut: null }, { printable: true })
  if (!sheet) return notFound(c)

  const kept = printJourney(c)
  const journey = kept?.campaign_id === campaign.publicId ? kept : storedJourney(c, campaign)
  if (journey && !isUnmeasured(c)) await recordRevisionEvent("revision_pdf_requested", journey, journey.journey_id)
  const groupUrl = `${baseUrl(c)}/r/${campaign.shortPath}/groupe?from=print`
  return c.json<RevisionPrintModel>({ notionName: campaign.notionName, sheet, groupUrl })
}

/** [étape, secondes, empreinte de l'entraînement corrigé] : ce que Rails garde en session pour chaque campagne. */
const Grant = z.tuple([z.enum(["practice", "print"]), z.number(), z.string()])
type Stage = "practice" | "print"

const markGrant = (c: AppContext, { publicId }: RevisionCampaign, stage: Stage, digest: string): void =>
  keepLast(c, GRANTS, publicId, [stage, Math.floor(Date.now() / 1000), digest])

/** L'empreinte corrigée si l'étape est débloquée depuis moins de 30 minutes ; imprimer vaut aussi corriger. */
function validGrant(c: AppContext, { publicId }: RevisionCampaign, stage: Stage): string | null {
  const { data } = Grant.safeParse(entriesOf(c, GRANTS)[publicId])
  if (!data) return null
  const [granted, seconds, digest] = data
  const isFresh = seconds >= Math.floor((Date.now() - GRANT_MS) / 1000)
  return isFresh && (granted === stage || granted === "print") ? digest : null
}

export default (router: Router): void => {
  router.get("/api/r/:short_path", open(), opened(show))
  router.post("/api/r/:short_path/commencer", open(), opened(start))
  router.post("/api/r/:short_path/corriger", open(), opened(check))
  router.post("/api/r/:short_path/contact", open(), opened(contact))
  router.get("/api/r/:short_path/imprimer", open(), opened(print))

  // lnclass.com/r1 : la dernière adresse de l'application ; jamais un chemin réservé, et une campagne non publiée est inconnue.
  router.get("/api/:short_path", open(), async (c) => {
    const shortPath = c.req.param("short_path")
    if (!RevisionShortPath.ROUTE.test(shortPath) || !(await new RevisionShortPathConstraint().matches({ shortPath }))) return notFound(c)
    return opened(show)(c)
  })
}

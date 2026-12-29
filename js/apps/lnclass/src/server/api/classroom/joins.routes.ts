import { databaseTransaction } from "@lnclass/db"
import { StudentRegistrationInput } from "@lnclass/domain/classroom/dtos/student-registration-input"
import { JoinPolicy } from "@lnclass/domain/classroom/policies/join-policy"
import { JoinAsStudent } from "@lnclass/domain/classroom/use-cases/join-as-student"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { JoinModel } from "#contracts/classroom/joins.ts"
import type { StudentEntryModel } from "#contracts/identity/student-entries.ts"
import { t } from "#i18n/server.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { recordInviteOpened, recordSignupStarted } from "#server/http/growth.ts"
import { open } from "#server/http/guards.ts"
import { HOME_PATHS } from "#server/http/paths.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { forbidden, redirectTo, sendResult } from "#server/http/responses.ts"
import { confirmedStudentEntry, entryStage, keepStudentEntry, studentEntry } from "#server/http/visit-session.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ClassroomChangePreviewQuery } from "#server/infrastructure/classroom/queries/classroom-change-preview-query.ts"
import { JoinPreviewQuery, type LinkRow } from "#server/infrastructure/classroom/queries/join-preview-query.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { CLASS_LINK_RATE_LIMIT, keepLinkInvalid, pickerErrors } from "./class-picker.ts"
import { registrationPage } from "./student-registration-page.ts"

const SIGNUP_PATH = "/student-signup"
const CHOICE_PATH = "/students/classroom/new"
// La clé de la session de Rails : ?s= et ?i= attendent la fin de l'entrée, pour ce lien et 30 minutes.
const ATTRIBUTION_KEY = "signup_attribution"
const ATTRIBUTION_TTL_SECONDS = (30 * MINUTE_MS) / 1000

type Link = { token: string; preview: LinkRow }

export default (router: Router): void => {
  const limit = rateLimit({ ...CLASS_LINK_RATE_LIMIT, refuse: refuseTooMany })

  router.get("/api/c/:code", open(), limit, async (c) => {
    if (isOtherRole(c)) return forbidden(c)
    const { actor } = c.var
    const token = tokenOf(c)
    const enrolled = actor && (await sendEnrolledOn(c, actor.userId, token))
    if (enrolled) return enrolled

    const link = await findLink(token)
    // IL-09 : le visiteur d'une classe archivée retombe sur la voie standard ; l'élève connecté, lui, lit « archivée » (ADR-0088).
    if (!link || (!actor && link.preview.archived)) return leaveDeadLink(c)
    if (!actor) {
      rememberAttribution(c, link.token)
      await recordArrival(c, link.token)
      if (!link.preview.full) return c.json(await visitorPage(c, link))
    }
    return c.json(joinPage(c, link))
  })

  // Un visiteur s'inscrit par /student-signup. L'élève entre par le jeton, résolu de nouveau : cette voie lève un retrait.
  router.post("/api/c/:code", open(), limit, async (c) => {
    if (isOtherRole(c)) return forbidden(c)
    const link = await findLink(tokenOf(c))
    if (!link) return leaveDeadLink(c)
    const { actor } = c.var
    if (!actor) return redirectTo(c, `/c/${link.token}`)

    const result = await joinAsStudent().call({ actor, dto: new StudentRegistrationInput({ linkToken: link.token }) })
    // Un refus nomme sa raison, en 403 ; la page d'une classe archivée la tait et propose de choisir sa classe.
    if (!result.ok && result.code === "forbidden") {
      const errors = link.preview.archived ? {} : pickerErrors(result.errors)
      return c.json({ ...joinPage(c, link), errors }, 403)
    }
    const joined = () => redirectTo(c, HOME_PATHS.student_home, { notice: t("classroom.joins.create.welcome") })
    return sendResult(c, result, joined, { modelKey: StudentRegistrationInput.modelKey, extra: joinPage(c, link) })
  })
}

const joinAsStudent = () =>
  new JoinAsStudent({
    classrooms: new ClassroomRepository(),
    schools: new SchoolRepository(),
    taxonomy: new TaxonomyRepository(),
    memberships: new MembershipRepository(),
    policy: new JoinPolicy(),
    transaction: databaseTransaction,
    clock: systemClock,
    eventLog: new EventLogRepository(),
  })

/** Un compte non élève, ou une session d'équipe sans second facteur (sans acteur). */
const isOtherRole = (c: AppContext): boolean => c.var.session !== null && !c.var.actor?.isStudent

/** Seul un jeton de 12 caractères hexadécimaux ouvre une classe ; un ancien code n'est jamais cherché. */
const tokenOf = (c: AppContext): string | null => StudentRegistrationInput.normalizeLinkToken(c.req.param("code") ?? null)

async function findLink(token: string | null): Promise<Link | null> {
  const preview = await new JoinPreviewQuery().link({ token })
  return preview && token ? { token, preview } : null
}

const joinPage = (c: AppContext, { token, preview }: Link): JoinModel => ({
  stage: "join",
  isStudent: c.var.actor !== null,
  linkToken: token,
  preview,
  errors: {},
})

function refuseTooMany(c: AppContext): Response {
  const errors = { base: [t("errors.codes.rate_limited")] }
  return c.json({ stage: "join", isStudent: c.var.actor !== null, linkToken: null, preview: null, errors } satisfies JoinModel, 429)
}

/** UDR-0102 §3.3 : le lien d'une autre classe ouverte demande « Changer de classe ? » ; sa propre classe, un lien mort ou archivé : l'accueil. */
async function sendEnrolledOn(c: AppContext, studentId: number, token: string | null): Promise<Response | null> {
  const preview = new ClassroomChangePreviewQuery()
  const current = await preview.current({ studentId })
  if (!current) return null
  const target = await preview.linked({ token })
  const isOther = target !== null && target.publicId !== current.publicId
  return redirectTo(c, isOther ? `/students/classroom/change/confirm?link_token=${token}` : HOME_PATHS.student_home)
}

/** L'entrée d'un visiteur oublie le lien mort (numéro et code gardés) : sinon /student-signup renverrait ici, sans fin. */
function leaveDeadLink(c: AppContext): Response {
  keepLinkInvalid(c)
  if (c.var.actor) return redirectTo(c, CHOICE_PATH)
  const entry = confirmedStudentEntry(c)
  if (entry?.linkToken) keepStudentEntry(c, { contact: entry.contact, pin: entry.pin, confirmed: true, linkToken: null })
  return redirectTo(c, SIGNUP_PATH)
}

/** UDR-0176 §3.4 : d'abord l'entrée, la classe au-dessus ; le numéro inconnu confirmé, l'inscription, la classe déjà choisie. */
async function visitorPage(c: AppContext, { token, preview }: Link) {
  const entry = confirmedStudentEntry(c)
  if (entry) {
    const form = new StudentRegistrationInput({ linkToken: token, contact: entry.contact, ...keptAttribution(c, token) })
    return registrationPage(form, { isEntry: true })
  }
  const pending = studentEntry(c)
  const { classroomName, schoolName } = preview
  return {
    stage: entryStage(pending),
    contact: pending?.contact ?? null,
    known: null,
    linkToken: token,
    preview: { classroomName, schoolName },
    errors: {},
  } satisfies StudentEntryModel
}

/** La dernière valeur d'un nom répété, comme Rack. */
const sentLast = (c: AppContext, name: string): string | null => c.req.queries(name)?.at(-1) ?? null

/** Déclaratifs, jamais un droit : la saisie ne garde que « qr » et un code bien formé. */
function rememberAttribution(c: AppContext, token: string): void {
  const sent = { arrivalSource: sentLast(c, "s"), inviteCode: sentLast(c, "i") }
  const { arrivalSource, inviteCode } = new StudentRegistrationInput(sent)
  if (arrivalSource || inviteCode)
    c.var.cookies.session.set(ATTRIBUTION_KEY, { link_token: token, s: arrivalSource, i: inviteCode, at: nowSeconds() })
}

function keptAttribution(c: AppContext, token: string) {
  const data = c.var.cookies.session.get(ATTRIBUTION_KEY)
  if (typeof data !== "object" || data === null || Array.isArray(data) || data.link_token !== token) return {}
  if (nowSeconds() - Number(data.at ?? 0) > ATTRIBUTION_TTL_SECONDS) return {}
  return { arrivalSource: typeof data.s === "string" ? data.s : null, inviteCode: typeof data.i === "string" ? data.i : null }
}
const nowSeconds = (): number => Math.floor(Date.now() / 1000)

/** Le lien d'une classe, son QR ou le code d'un camarade : une invitation ouverte, et le début d'une inscription. */
async function recordArrival(c: AppContext, token: string): Promise<void> {
  const kind = sentLast(c, "i")?.trim() ? "student_code" : sentLast(c, "s") === "qr" ? "qr" : "class_link"
  await recordInviteOpened(c, { kind, token })
  await recordSignupStarted(c, { role: "student", flow: "class_link" })
}

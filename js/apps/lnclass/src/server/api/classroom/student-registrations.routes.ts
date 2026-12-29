import { databaseTransaction } from "@lnclass/db"
import { StudentRegistrationInput } from "@lnclass/domain/classroom/dtos/student-registration-input"
import { JoinPolicy } from "@lnclass/domain/classroom/policies/join-policy"
import { RegisterStudent } from "@lnclass/domain/classroom/use-cases/register-student"
import { systemClock } from "@lnclass/domain/shared/clock"
import { SentStudentRegistration, StudentRegistrationBody } from "#contracts/classroom/student-registrations.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { redirectToHome, startSession } from "#server/http/authentication.ts"
import { readJson } from "#server/http/body.ts"
import { clientIp, userAgent } from "#server/http/client.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { recordSignupStarted, registrationOrigin } from "#server/http/growth.ts"
import { open } from "#server/http/guards.ts"
import { HOME_PATHS } from "#server/http/paths.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { forbidden, redirectTo, sendResult } from "#server/http/responses.ts"
import { confirmedStudentEntry, entrySchoolPublicId, forgetStudentEntry, keepStudentEntry } from "#server/http/visit-session.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { InviteCodeRepository } from "#server/infrastructure/classroom/repositories/invite-code-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { SignupAttributionRepository } from "#server/infrastructure/classroom/repositories/signup-attribution-repository.ts"
import { RegistrationRepository } from "#server/infrastructure/identity/repositories/registration-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { CLASS_LINK_RATE_LIMIT, LINK_RATE_LIMIT, pickerErrors, pickerFields, pickerQuery, takeLinkInvalid } from "./class-picker.ts"
import { registrationPage } from "./student-registration-page.ts"

const SCOPE = "student_registration"
const SIGNUP_RATE_LIMIT = { to: 5, withinMs: MINUTE_MS, scope: "classroom/student_registrations", name: "signup" } as const
/** ADR-0141 §4.2 : après l'entrée, toute une classe s'inscrit derrière un wifi. */
const ENTRY_RATE_LIMIT = { to: 60, withinMs: MINUTE_MS, scope: "identity/student_entry_registrations" } as const

const registerStudent = () =>
  new RegisterStudent({
    classrooms: new ClassroomRepository(),
    schools: new SchoolRepository(),
    taxonomy: new TaxonomyRepository(),
    registrations: new RegistrationRepository(),
    memberships: new MembershipRepository(),
    sessions: new SessionRepository(),
    policy: new JoinPolicy(),
    transaction: databaseTransaction,
    digestKey: secretDigestKey(),
    clock: systemClock,
    attributions: new SignupAttributionRepository(),
    inviteCodes: new InviteCodeRepository(),
    eventLog: new EventLogRepository(),
    users: new UserRepository(),
  })

/** Les choix renvoyés en GET, sans JavaScript ; jamais les codes secrets, qui n'y sont pas relus. */
function sentInQuery(c: AppContext) {
  const sent = (field: string) => c.req.queries(`${SCOPE}[${field}]`)?.at(-1) ?? null
  const person = { lastName: sent("last_name"), firstName: sent("first_name"), gender: sent("gender"), contact: sent("contact") }
  return { ...person, ...pickerQuery(c, SCOPE) }
}

/**
 * Le jeton d'un lien, sans code : l'envoi compte avec les ouvertures du lien. Un code posté garde les deux plafonds : l'inscription
 * retombe dessus quand le jeton ne résout rien, et un faux jeton n'ouvre pas la devinette de codes.
 */
async function isLinkSend(c: AppContext): Promise<boolean> {
  const { link_token: token = null, join_code: joinCode } = await readJson(c, SentStudentRegistration)
  return !joinCode?.trim() && StudentRegistrationInput.normalizeLinkToken(token) !== null
}
async function isEntrySend(c: AppContext): Promise<boolean> {
  const { entry_mode: entryMode, join_code: joinCode } = await readJson(c, SentStudentRegistration)
  return entryMode === "1" && !joinCode?.trim() && confirmedStudentEntry(c) !== null
}
const isNarrowSend = async (c: AppContext): Promise<boolean> => !(await isLinkSend(c)) && !(await isEntrySend(c))

/** Après l'entrée, numéro et code viennent d'elle, jamais du formulaire. Un ancien onglet en trois étapes fait foi, et l'entrée s'oublie. */
async function readForm(c: AppContext) {
  const body = await readJson(c, StudentRegistrationBody)
  const kept = confirmedStudentEntry(c)
  const entry = body.entry_mode === "1" ? kept : null
  if (kept && !entry) forgetStudentEntry(c)
  const form = new StudentRegistrationInput({
    ...pickerFields(body),
    lastName: body.last_name ?? null,
    firstName: body.first_name ?? null,
    gender: body.gender ?? null,
    contact: entry ? entry.contact : (body.contact ?? null),
    pin: entry ? entry.pin : (body.pin ?? null),
    pinConfirmation: entry ? entry.pin : (body.pin_confirmation ?? null),
    linkToken: body.link_token ?? null,
    joinCode: body.join_code ?? null,
    arrivalSource: body.arrival_source ?? null,
    inviteCode: body.invite_code ?? null,
  })
  return { form, page: { isEntry: entry !== null, schoolQ: body.school_q } }
}

async function refuse(c: AppContext): Promise<Response> {
  const { form, page } = await readForm(c)
  return c.json(await registrationPage(form, { ...page, rateLimited: true }), 429)
}

export default (router: Router): void => {
  router.get("/api/student-signup", open(), async (c) => {
    if (c.var.session) return redirectToHome(c)

    await recordSignupStarted(c, { role: "student", flow: "registration" })
    const entry = confirmedStudentEntry(c)
    // L'entrée faite par un lien s'inscrit sur sa page ; « Ce n'est pas ta classe ? » oublie le lien, numéro et code gardés.
    if (entry?.linkToken) {
      if (c.req.query("other_classroom") === undefined) return redirectTo(c, `/c/${entry.linkToken}`)
      keepStudentEntry(c, { contact: entry.contact, pin: entry.pin, confirmed: true, linkToken: null })
    }

    const sent = sentInQuery(c)
    // Le QR de l'établissement (/ecole/<id>) le choisit d'avance, si la requête n'en porte pas.
    const school = entry && !new StudentRegistrationInput(sent).schoolPublicId ? { schoolPublicId: entrySchoolPublicId(c) } : {}
    const form = new StudentRegistrationInput({ ...sent, ...school })
    const schoolQ = c.req.queries("school_q")?.at(-1)
    return c.json(await registrationPage(form, { isEntry: entry !== null, schoolQ, linkInvalid: takeLinkInvalid(c) }))
  })

  router.post(
    "/api/student-signup",
    open(),
    rateLimit({ ...CLASS_LINK_RATE_LIMIT, when: isLinkSend, refuse }),
    // Taper des codes dans l'inscription est la même devinette que leur vérification ; l'envoi seul a en plus son plafond.
    rateLimit({ ...LINK_RATE_LIMIT, when: isNarrowSend, refuse }),
    rateLimit({ ...SIGNUP_RATE_LIMIT, when: isNarrowSend, refuse }),
    rateLimit({ ...ENTRY_RATE_LIMIT, when: isEntrySend, refuse }),
    async (c) => {
      const { entry_mode: entryMode } = await readJson(c, SentStudentRegistration)
      if (entryMode === "1" && !confirmedStudentEntry(c))
        return redirectTo(c, "/student", { alert: t("classroom.student_registrations.create.entry_expired") })

      const { form, page } = await readForm(c)
      const sender = { ip: clientIp(c), userAgent: userAgent(c), origin: registrationOrigin(c) }
      const result = await registerStudent().call({ actor: c.var.actor, dto: form, ...sender })
      // Classe complète, élève déjà inscrit : la raison en tête du formulaire, en 403.
      if (!result.ok && result.code === "forbidden") {
        if (Object.keys(result.errors).length === 0) return forbidden(c)
        return c.json({ ...(await registrationPage(form, page)), errors: pickerErrors(result.errors) }, 403)
      }
      const registered = async ({ token }: { token: string }) => {
        await startSession(c, token)
        return redirectTo(c, HOME_PATHS.student_home, { notice: t("classroom.student_registrations.create.welcome") })
      }
      return sendResult(c, result, registered, { input: form, ...(!result.ok && { extra: await registrationPage(form, page) }) })
    },
  )
}

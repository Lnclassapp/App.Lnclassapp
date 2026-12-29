import { databaseTransaction } from "@lnclass/db"
import { TeacherRegistrationInput } from "@lnclass/domain/identity/dtos/teacher-registration-input"
import { RegisterTeacherPolicy } from "@lnclass/domain/identity/policies/register-teacher-policy"
import { RegisterTeacher } from "@lnclass/domain/identity/use-cases/register-teacher"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import {
  TeacherRegistrationBody,
  type TeacherRegistrationForm,
  type TeacherRegistrationModel,
} from "#contracts/identity/teacher-registrations.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { redirectToHome, startSession } from "#server/http/authentication.ts"
import { readJson } from "#server/http/body.ts"
import { clientIp, userAgent } from "#server/http/client.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { recordInviteOpened, recordSignupStarted, registrationOrigin } from "#server/http/growth.ts"
import { open } from "#server/http/guards.ts"
import { HOME_PATHS } from "#server/http/paths.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { forgetStudentEntry, newNumberEntry } from "#server/http/visit-session.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { ReferentialOptionsQuery } from "#server/infrastructure/catalog/queries/referential-options-query.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ReferralQuery } from "#server/infrastructure/identity/queries/referral-query.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { InviteLinkRepository } from "#server/infrastructure/identity/repositories/invite-link-repository.ts"
import { ReferralRepository } from "#server/infrastructure/identity/repositories/referral-repository.ts"
import { RegistrationRepository } from "#server/infrastructure/identity/repositories/registration-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { TeacherMaterialRepository } from "#server/infrastructure/identity/repositories/teacher-material-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolPreviewQuery } from "#server/infrastructure/school/queries/school-preview-query.ts"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { schoolSearchModel, withSchoolDrena } from "../classroom/school-search-field.ts"

const SCOPE = "identity/teacher_registrations"
const SIGNUP = { role: "teacher", flow: "teacher" }

const registerTeacher = () =>
  new RegisterTeacher({
    registrations: new RegistrationRepository(),
    schools: new SchoolRepository(),
    drenas: new DrenaRepository(),
    inviteLinks: new InviteLinkRepository(),
    taxonomy: new TaxonomyRepository(),
    sessions: new SessionRepository(),
    referrals: new ReferralRepository(),
    auditLog: new AuditLogRepository(),
    policy: new RegisterTeacherPolicy(),
    transaction: databaseTransaction,
    digestKey: secretDigestKey(),
    clock: systemClock,
    teacherMaterials: new TeacherMaterialRepository(),
    eventLog: new EventLogRepository(),
    users: new UserRepository(),
  })

/** Un lien encore valable : son établissement, ou le collègue qui parraine ; null laisse la voie standard. */
async function inviteOf(token: string | null): Promise<TeacherRegistrationForm["invite"]> {
  const link = token === null ? null : await new InviteLinkRepository().resolve({ token })
  if (token === null || !link?.isValid) return null
  if (link.sponsor) {
    const sponsor = link.referrerId === null ? null : await new ReferralQuery().referrerName({ userId: link.referrerId })
    return sponsor === null ? null : { token, sponsor }
  }
  const preview = await new SchoolPreviewQuery().call({ schoolId: link.schoolId })
  return preview && { token, preview }
}

type PageOptions = {
  entryContact: string | null
  schoolQ?: string | undefined
  /** Ouvert par son adresse, un lien est invalide même mal formé (oublié par la saisie). */
  byLink?: boolean
}
async function registrationPage(form: TeacherRegistrationInput, options: PageOptions): Promise<TeacherRegistrationForm> {
  const { entryContact, schoolQ, byLink = form.inviteToken !== null } = options
  const invite = await inviteOf(form.inviteToken)
  const { materials } = await new ReferentialOptionsQuery().call()
  return {
    stage: "registration",
    entryContact,
    invite,
    inviteInvalid: byLink && invite === null,
    values: {
      contact: entryContact === null ? form.rawContact : null,
      material_slug: form.materialSlug,
      last_name: form.lastName,
      first_name: form.firstName,
      gender: form.gender,
    },
    materials: materials.map(({ slug, name }) => ({ slug, name })),
    search: invite && "preview" in invite ? null : await schoolSearchModel(form.schoolPublicId, schoolQ),
    errors: {},
  }
}

/** Le numéro sans compte gardé par /login ou /teacher. */
const keptContact = (c: AppContext): string | null => newNumberEntry(c)?.contact ?? null
const sentSearch = (c: AppContext): string | undefined => c.req.queries("school_q")?.at(-1)

/** Le numéro vient du champ de l'étape 1 ; sans ce champ, de l'entrée. */
async function readForm(c: AppContext) {
  const body = await readJson(c, TeacherRegistrationBody)
  const entryContact = body.contact === undefined ? keptContact(c) : null
  const fields = await withSchoolDrena({
    lastName: body.last_name ?? null,
    firstName: body.first_name ?? null,
    gender: body.gender ?? null,
    contact: entryContact ?? body.contact ?? null,
    pin: body.pin ?? null,
    schoolPublicId: body.school_public_id ?? null,
    materialSlug: body.material_slug ?? null,
    inviteToken: body.invite_token ?? null,
  })
  return { form: new TeacherRegistrationInput(fields), entryContact }
}

async function refuseSend(c: AppContext): Promise<Response> {
  const { form, entryContact } = await readForm(c)
  return c.json({ ...(await registrationPage(form, { entryContact })), errors: { base: [t("errors.codes.rate_limited")] } }, 429)
}
const refuseLink = (c: AppContext): Response => c.json({ stage: "rate_limited", errors: {} } satisfies TeacherRegistrationModel, 429)

export default (router: Router): void => {
  router.get("/api/teacher-signup", open(), async (c) => {
    if (c.var.session) return redirectToHome(c)
    const schoolQ = sentSearch(c)
    // L'inscription commence à /teacher, numéro d'abord ; sauf le numéro déjà donné, ou la recherche d'un formulaire déjà ouvert.
    if (c.req.queries("confirmed")?.at(-1) !== "1" && isBlank(schoolQ ?? "")) return redirectTo(c, "/teacher")

    await recordSignupStarted(c, SIGNUP)
    return c.json(await registrationPage(new TeacherRegistrationInput(), { entryContact: keptContact(c), schoolQ }))
  })

  /** Le même formulaire, l'établissement déjà choisi. Un lien invalide ouvre la voie standard avec l'alerte, sans dire pourquoi. */
  router.get(
    "/api/i/:token",
    open(),
    // Le lien a son propre compteur ; au-delà, rien n'est révélé.
    rateLimit({ to: 10, withinMs: MINUTE_MS, scope: SCOPE, name: "invite_link", refuse: refuseLink }),
    async (c) => {
      const token = c.req.param("token")
      const { actor, session } = c.var
      if (actor?.role === "teacher" && actor.schoolId !== null) return redirectTo(c, `/teachers/schools/join/${encodeURIComponent(token)}`)
      if (session) return redirectToHome(c)

      await recordInviteOpened(c, { kind: "teacher_link", token })
      await recordSignupStarted(c, SIGNUP)
      const form = new TeacherRegistrationInput({ inviteToken: token })
      return c.json(await registrationPage(form, { entryContact: keptContact(c), schoolQ: sentSearch(c), byLink: true }))
    },
  )

  router.post("/api/teacher-signup", open(), rateLimit({ to: 5, withinMs: MINUTE_MS, scope: SCOPE, refuse: refuseSend }), async (c) => {
    const { form, entryContact } = await readForm(c)
    const sender = { ip: clientIp(c), userAgent: userAgent(c), origin: registrationOrigin(c) }
    const result = await registerTeacher().call({ actor: c.var.actor, dto: form, ...sender })
    const registered = async ({ token }: { token: string }) => {
      forgetStudentEntry(c)
      await startSession(c, token)
      return redirectTo(c, HOME_PATHS.teacher_home, { notice: t("identity.teacher_registrations.create.welcome") })
    }
    return sendResult(c, result, registered, {
      input: form,
      ...(!result.ok && { extra: await registrationPage(form, { entryContact }) }),
    })
  })
}

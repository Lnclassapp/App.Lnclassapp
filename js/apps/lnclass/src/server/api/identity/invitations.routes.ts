import { databaseTransaction } from "@lnclass/db"
import { InvitationAcceptanceInput } from "@lnclass/domain/identity/dtos/invitation-acceptance-input"
import type { User } from "@lnclass/domain/identity/entities/user"
import { AcceptInvitation } from "@lnclass/domain/identity/use-cases/accept-invitation"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type ExpiredInvitationModel, InvitationAcceptanceBody, type InvitationFormModel } from "#contracts/identity/invitations.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { SIGN_IN_PATH } from "#server/http/paths.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { formRateLimited, redirectTo, sendErrors, sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { InvitationRepository } from "#server/infrastructure/identity/repositories/invitation-repository.ts"
import { RegistrationRepository } from "#server/infrastructure/identity/repositories/registration-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { StaffRepository } from "#server/infrastructure/school/repositories/staff-repository.ts"

const EXPIRED: ExpiredInvitationModel = { expired: true }

const acceptance = () =>
  new AcceptInvitation({
    invitations: new InvitationRepository(),
    registrations: new RegistrationRepository(),
    staffs: new StaffRepository(),
    auditLog: new AuditLogRepository(),
    transaction: databaseTransaction,
    digestKey: secretDigestKey(),
    clock: systemClock,
  })

/** L'établissement qu'une direction invitée rejoint ; null pour l'équipe. */
async function schoolName(schoolId: number | null): Promise<string | null> {
  return schoolId === null ? null : ((await new SchoolRepository().findById({ id: schoolId }))?.name ?? null)
}

/** La lecture refusée rend quand même le formulaire, avec son erreur ; un lien inconnu ou expiré n'y dit rien de plus. */
async function readRateLimited(c: AppContext): Promise<Response> {
  const result = await acceptance().check({ token: c.req.param("token") ?? "" })
  const form: InvitationFormModel = { schoolName: result.ok ? await schoolName(result.value.schoolId) : null }
  return sendErrors(c, { base: [t("errors.codes.rate_limited")] }, 429, form)
}

// Un seul compteur pour la lecture et l'envoi, comme la limite sans `only:` de Rails.
const LIMIT = { to: 5, withinMs: MINUTE_MS, scope: "identity/invitations" }

export default (router: Router): void => {
  router.get("/api/invitations/:token", open(), rateLimit({ ...LIMIT, refuse: readRateLimited }), async (c) => {
    const result = await acceptance().check({ token: c.req.param("token") })
    if (!result.ok && result.code === "expired") return c.json(EXPIRED, 410)
    return sendResult(c, result, async ({ schoolId }): Promise<InvitationFormModel> => ({ schoolName: await schoolName(schoolId) }))
  })

  // Aucune session n'est ouverte. Le numéro attend « Se connecter » dans la session Rails (cookie chiffré), jamais dans une
  // adresse ni dans un message (UDR-0054 §3.8).
  router.post("/api/invitations/:token", open(), rateLimit({ ...LIMIT, refuse: formRateLimited }), async (c) => {
    const body = await readJson(c, InvitationAcceptanceBody)
    const {
      last_name: lastName = null,
      first_name: firstName = null,
      gender = null,
      pin = null,
      pin_confirmation: pinConfirmation = null,
    } = body
    const dto = new InvitationAcceptanceInput({ lastName, firstName, gender, pin, pinConfirmation })
    const result = await acceptance().call({ token: c.req.param("token"), dto })
    // Des erreurs vides : l'écran remplace le formulaire par « lien expiré », sans notification de panne.
    if (!result.ok && result.code === "expired") return sendErrors(c, {}, 422, EXPIRED)
    const accepted = ({ contact, role }: User) => {
      c.var.cookies.session.set("login_contact", contact)
      const notice = role === "school_admin" ? "accepted_school_admin" : "accepted"
      return redirectTo(c, SIGN_IN_PATH, { notice: t(`identity.invitations.accept.${notice}`) })
    }
    return sendResult(c, result, accepted, { input: dto })
  })
}

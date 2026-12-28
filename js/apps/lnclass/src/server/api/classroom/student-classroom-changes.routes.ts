import { databaseTransaction } from "@lnclass/db"
import { StudentRegistrationInput } from "@lnclass/domain/classroom/dtos/student-registration-input"
import { JoinPolicy } from "@lnclass/domain/classroom/policies/join-policy"
import { ChangeClassroom } from "@lnclass/domain/classroom/use-cases/change-classroom"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { ErrorRecord } from "@lnclass/domain/shared/errors"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import {
  type ClassroomChangeFields,
  type ClassroomSide,
  type ConfirmClassroomChangeModel,
  StudentClassroomChangeBody,
  type StudentClassroomChangeModel,
} from "#contracts/classroom/student-classroom-changes.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import { clientIp } from "#server/http/client.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { log } from "#server/http/log.ts"
import { HOME_PATHS } from "#server/http/paths.ts"
import { MINUTE_MS, perAccount, rateLimit } from "#server/http/rate-limit.ts"
import { redirectTo } from "#server/http/responses.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ClassroomChangePreviewQuery, type Side } from "#server/infrastructure/classroom/queries/classroom-change-preview-query.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import {
  CLASS_LINK_RATE_LIMIT,
  classPickerModel,
  keepLinkInvalid,
  pickerErrors,
  pickerFields,
  pickerQuery,
  takeLinkInvalid,
} from "./class-picker.ts"

const SCOPE = "student_classroom_change"
const CHANGE_PATH = "/students/classroom/change"
const CHOICE_PATH = "/students/classroom/new"
const RATE_LIMITED = { base: ["rate_limited"] }

/** Ce que l'élève envoie, en GET ou en POST : le jeton du lien (isLink, même mal formé) ou les choix de la cascade. */
type Submitted = { form: StudentRegistrationInput; isLink: boolean; schoolQ: string | null | undefined }
type RefusalStatus = 403 | 409 | 422 | 429

const preview = () => new ClassroomChangePreviewQuery()
const currentOf = (c: AppContext): Promise<Side | null> => preview().current({ studentId: perAccount(c) })

function submitted(
  linkToken: string | null | undefined,
  choices: ReturnType<typeof pickerFields>,
  schoolQ: Submitted["schoolQ"],
): Submitted {
  const isLink = !isBlank(linkToken ?? "")
  return { form: new StudentRegistrationInput(isLink ? { linkToken: linkToken ?? null } : choices), isLink, schoolQ }
}
const last = (c: AppContext, name: string) => c.req.queries(name)?.at(-1)
const fromQuery = (c: AppContext): Submitted =>
  submitted(last(c, "link_token"), pickerQuery(c, SCOPE) ?? pickerFields({}), last(c, "school_q"))
async function fromBody(c: AppContext): Promise<Submitted> {
  const { link_token: linkToken, school_q: schoolQ, ...choices } = await readJson(c, StudentClassroomChangeBody)
  return submitted(linkToken, pickerFields(choices), schoolQ)
}

const cascadeOf = ({ drenaPublicId, schoolPublicId, levelSlug }: Side, { level = true } = {}) =>
  new StudentRegistrationInput({ drenaPublicId, schoolPublicId, levelSlug: level ? levelSlug : null })

async function page(current: Side, form: StudentRegistrationInput, schoolQ: Submitted["schoolQ"], linkInvalid = false) {
  const { publicId, name, schoolName } = current
  const model: StudentClassroomChangeModel = {
    linkInvalid,
    current: { publicId, name, schoolName },
    picker: await classPickerModel(form, schoolQ),
  }
  return model
}

/**
 * La page « Changer de classe » avec une raison en tête ou sous la classe, la cascade sur la classe visée. Sans classe active (archivée
 * entre la confirmation et l'envoi) : « Choisis ta classe », qui dit pourquoi.
 */
async function refuse(
  c: AppContext,
  { form, schoolQ }: Submitted,
  { errors, status, side = null }: { errors: ErrorRecord; status: RefusalStatus; side?: Side | null },
): Promise<Response> {
  const current = await currentOf(c)
  if (!current) return redirectTo(c, CHOICE_PATH, { alert: pickerErrors(ChangeClassroom.NO_ACTIVE_CLASSROOM).base?.[0] ?? "" })
  const shown = form.linkToken === null ? form : cascadeOf(side ?? current)
  const texts = errors === RATE_LIMITED ? { base: [t("errors.codes.rate_limited")] } : pickerErrors(errors)
  return c.json({ ...(await page(current, shown, schoolQ)), errors: texts }, status)
}

function refuseDeadLink(c: AppContext): Response {
  keepLinkInvalid(c)
  return redirectTo(c, CHANGE_PATH)
}

/** null : la confirmation peut s'afficher. */
function refusalOf(
  form: StudentRegistrationInput,
  current: Side,
  destination: Side | null,
): { errors: ErrorRecord; status: RefusalStatus } | null {
  if (!destination) return { errors: { classroom_public_id: [form.classroomPublicId === null ? "blank" : "unavailable"] }, status: 422 }
  if (destination.publicId === current.publicId) return { errors: ChangeClassroom.SAME_CLASSROOM, status: 422 }
  return destination.full ? { errors: { base: ["classroom_full"] }, status: 403 } : null
}

const sideOf = ({ name, levelName, schoolName }: Side): ClassroomSide => ({ name, levelName, schoolName })
const fieldsOf = (form: StudentRegistrationInput): ClassroomChangeFields =>
  form.linkToken === null
    ? {
        drena_public_id: form.drenaPublicId ?? "",
        school_public_id: form.schoolPublicId ?? "",
        level_slug: form.levelSlug ?? "",
        classroom_public_id: form.classroomPublicId ?? "",
      }
    : { link_token: form.linkToken }

const changeClassroom = () =>
  new ChangeClassroom({
    classrooms: new ClassroomRepository(),
    schools: new SchoolRepository(),
    taxonomy: new TaxonomyRepository(),
    memberships: new MembershipRepository(),
    auditLog: new AuditLogRepository(),
    policy: new JoinPolicy(),
    transaction: databaseTransaction,
    clock: systemClock,
  })

export default (router: Router): void => {
  // Sans choix envoyés, l'établissement actuel seul, coché, et ses niveaux.
  router.get("/api/students/classroom/change", roles("student"), async (c) => {
    const linkInvalid = takeLinkInvalid(c)
    const current = await currentOf(c)
    // L'élève sans classe active choisit la sienne par « Choisis ta classe » (JoinAsStudent).
    if (!current) return redirectTo(c, CHOICE_PATH)
    const choices = pickerQuery(c, SCOPE)
    const form = choices ? new StudentRegistrationInput(choices) : cascadeOf(current, { level: false })
    return c.json(await page(current, form, last(c, "school_q"), linkInvalid))
  })

  // ADR-0085 §4.1 : la confirmation par lien dit si un jeton ouvre une classe ; elle partage le compteur du lien de classe.
  const limitLinks = rateLimit({
    ...CLASS_LINK_RATE_LIMIT,
    when: (c) => fromQuery(c).isLink,
    refuse: (c) => refuse(c, fromQuery(c), { errors: RATE_LIMITED, status: 429 }),
  })
  // Rien n'est écrit : la classe visée est relue pour la montrer ; une classe impossible renvoie à la cascade.
  router.get("/api/students/classroom/change/confirm", roles("student"), limitLinks, async (c) => {
    const current = await currentOf(c)
    if (!current) return redirectTo(c, CHOICE_PATH)
    const sent = fromQuery(c)
    const { form, isLink } = sent
    const destination = await (isLink ? preview().linked({ token: form.linkToken }) : preview().chosen(form))
    if (isLink && !destination) {
      // ADR-0088 : le lien d'une classe archivée dit son motif, comme à l'envoi ; tout autre lien mort, « plus valable ».
      if (!(await preview().isArchivedLink({ token: form.linkToken }))) return refuseDeadLink(c)
      return refuse(c, sent, { errors: { base: ["classroom_archived"] }, status: 403 })
    }
    const refusal = refusalOf(form, current, destination)
    if (refusal || !destination) return refuse(c, sent, { ...(refusal ?? { errors: {}, status: 422 }), side: destination })
    return c.json({
      current: sideOf(current),
      destination: sideOf(destination),
      otherSchool: destination.schoolPublicId !== current.schoolPublicId,
      viaLink: isLink,
      fields: fieldsOf(form),
    } satisfies ConfirmClassroomChangeModel)
  })

  // ADR-0095 §4.4 : 5 envois par minute et par compte, comme l'inscription.
  const limitSendings = rateLimit({
    to: 5,
    withinMs: MINUTE_MS,
    scope: "classroom/student_classroom_changes",
    by: perAccount,
    refuse: async (c) => refuse(c, await fromBody(c), { errors: RATE_LIMITED, status: 429 }),
  })
  // Seul cet envoi change la classe ; la garde est ChangeClassroom.
  router.post("/api/students/classroom/change", roles("student"), limitSendings, async (c) => {
    const sent = await fromBody(c)
    const { form: dto } = sent
    const result = await changeClassroom().call({ actor: c.var.actor, dto, ip: clientIp(c) })
    if (result.ok)
      return redirectTo(c, HOME_PATHS.student_home, {
        notice: t("classroom.student_classroom_changes.create.welcome", { classroom: result.value.name }),
      })
    if (result.code === "not_found") return refuseDeadLink(c)

    const side = await preview().linked({ token: dto.linkToken })
    if (result.code === "conflict")
      // Aucun contact dans le journal : l'élève et la classe visée, par leurs identifiants.
      log.warn("classroom.change_conflict", { user_id: c.var.actor.userId, to_classroom: side?.publicId ?? dto.classroomPublicId })
    const status = result.code === "forbidden" ? 403 : result.code === "conflict" ? 409 : 422
    return refuse(c, sent, { errors: result.errors, status, side })
  })
}

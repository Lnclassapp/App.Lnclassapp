import { databaseTransaction } from "@lnclass/db"
import { StudentRegistrationInput } from "@lnclass/domain/classroom/dtos/student-registration-input"
import { JoinPolicy } from "@lnclass/domain/classroom/policies/join-policy"
import { JoinAsStudent } from "@lnclass/domain/classroom/use-cases/join-as-student"
import { systemClock } from "@lnclass/domain/shared/clock"
import { StudentClassroomChoiceBody, type StudentClassroomChoiceModel } from "#contracts/classroom/student-classroom-choices.ts"
import { t } from "#i18n/server.ts"
import { queryParam, readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { HOME_PATHS } from "#server/http/paths.ts"
import { rateLimit } from "#server/http/rate-limit.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { StudentHomeQuery } from "#server/infrastructure/classroom/queries/student-home-query.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { HomeDestinationQuery } from "#server/infrastructure/identity/queries/home-destination-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { classPickerModel, LINK_RATE_LIMIT, pickerErrors, pickerFields, pickerQuery, takeLinkInvalid } from "./class-picker.ts"

const SCOPE = "student_classroom_choice"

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

async function readForm(c: AppContext) {
  const { join_code: joinCode, school_q: schoolQ, ...choices } = await readJson(c, StudentClassroomChoiceBody)
  return { form: new StudentRegistrationInput({ ...pickerFields(choices), joinCode: joinCode ?? null }), schoolQ }
}

async function page(form: StudentRegistrationInput, schoolQ: string | null | undefined, linkInvalid = false) {
  const model: StudentClassroomChoiceModel = { linkInvalid, joinCode: form.joinCode, picker: await classPickerModel(form, schoolQ) }
  return model
}

/** La DRENA et l'établissement de sa dernière classe. */
async function lastSchool(studentId: number) {
  const { drenaPublicId, schoolPublicId } = await new StudentHomeQuery().lastClassroom({ studentId })
  return { drenaPublicId, schoolPublicId }
}

export default (router: Router): void => {
  router.get("/api/students/classroom/new", roles("student"), async (c) => {
    const { actor } = c.var
    const linkInvalid = takeLinkInvalid(c)
    // IL-18 : l'élève déjà dans une classe active n'a rien à choisir ; son envoi est refusé par JoinAsStudent, en 403.
    if (await new HomeDestinationQuery().isEnrolled({ actor })) return redirectTo(c, HOME_PATHS.student_home)
    const form = new StudentRegistrationInput(pickerQuery(c, SCOPE) ?? (await lastSchool(actor.userId)))
    return c.json(await page(form, queryParam(c, "school_q"), linkInvalid))
  })

  // ADR code-de-classe §4.5 : taper des codes connecté est la même devinette que la vérification, au même compteur que le lien.
  const refuse = async (c: AppContext) => {
    const { form, schoolQ } = await readForm(c)
    return c.json({ ...(await page(form, schoolQ)), errors: { base: [t("errors.codes.rate_limited")] } }, 429)
  }
  router.post("/api/students/classroom", roles("student"), rateLimit({ ...LINK_RATE_LIMIT, refuse }), async (c) => {
    const { form, schoolQ } = await readForm(c)
    const result = await joinAsStudent().call({ actor: c.var.actor, dto: form })
    // Retiré de cette classe, classe complète, déjà inscrit : la raison en tête, en 403.
    if (!result.ok && result.code === "forbidden")
      return c.json({ ...(await page(form, schoolQ)), errors: pickerErrors(result.errors) }, 403)
    return sendResult(
      c,
      result,
      () => redirectTo(c, HOME_PATHS.student_home, { notice: t("classroom.student_classroom_choices.create.welcome") }),
      { modelKey: StudentRegistrationInput.modelKey, ...(!result.ok && { extra: await page(form, schoolQ) }) },
    )
  })
}

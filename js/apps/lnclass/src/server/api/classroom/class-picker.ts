import { StudentRegistrationInput } from "@lnclass/domain/classroom/dtos/student-registration-input"
import type { ErrorRecord } from "@lnclass/domain/shared/errors"
import type { ClassPickerModel, FormErrors } from "#contracts/classroom/class-picker.ts"
import { queryParam } from "#server/http/body.ts"
import type { AppContext } from "#server/http/env.ts"
import { translateErrors } from "#server/http/errors.ts"
import { MINUTE_MS } from "#server/http/rate-limit.ts"
import { LevelClassroomsQuery } from "#server/infrastructure/classroom/queries/level-classrooms-query.ts"
import { SchoolLevelsQuery } from "#server/infrastructure/school/queries/school-levels-query.ts"
import { schoolSearchModel } from "./school-search-field.ts"

/** JoinsController : la devinette de codes et la voie standard (10), le lien de classe (60), partagés par leurs scopes. */
export const LINK_RATE_LIMIT = { to: 10, withinMs: MINUTE_MS, scope: "classroom/joins" } as const
export const CLASS_LINK_RATE_LIMIT = { to: 60, withinMs: MINUTE_MS, scope: "classroom/links" } as const

type Choices = Pick<StudentRegistrationInput, "schoolPublicId" | "levelSlug" | "classroomPublicId">
type PickerBody = Partial<Record<"drena_public_id" | "school_public_id" | "level_slug" | "classroom_public_id", string | null | undefined>>

/** Les champs de la cascade, sous les noms de la saisie. */
export const pickerFields = (body: PickerBody) => ({
  drenaPublicId: body.drena_public_id ?? null,
  schoolPublicId: body.school_public_id ?? null,
  levelSlug: body.level_slug ?? null,
  classroomPublicId: body.classroom_public_id ?? null,
})

/** Les choix envoyés en GET (`student_classroom_choice[level_slug]=…`) ; null sans aucun d'eux. Toute autre forme est écartée. */
export function pickerQuery(c: AppContext, scope: string): ReturnType<typeof pickerFields> | null {
  const sent = (field: keyof PickerBody) => queryParam(c, `${scope}[${field}]`)
  const body = {
    drena_public_id: sent("drena_public_id"),
    school_public_id: sent("school_public_id"),
    level_slug: sent("level_slug"),
    classroom_public_id: sent("classroom_public_id"),
  }
  return Object.values(body).some((value) => value !== undefined) ? pickerFields(body) : null
}

/** Un identifiant forgé ou inactif ne liste rien, et un choix orphelin vide les listes d'après. null : liste non affichée. */
export async function classPickerModel(form: Choices, schoolQ: string | null | undefined): Promise<ClassPickerModel> {
  const { levelSlug, classroomPublicId } = form
  const search = await schoolSearchModel(form.schoolPublicId, schoolQ)
  const schoolPublicId = search.chosen?.publicId ?? null
  const levels = schoolPublicId === null ? null : await new SchoolLevelsQuery().call({ schoolPublicId })
  const isListed = levels?.some(({ slug }) => slug === levelSlug)
  const classrooms = isListed ? await new LevelClassroomsQuery().call({ schoolPublicId, levelSlug }) : null
  return { search, levels, levelSlug, classrooms, classroomPublicId }
}

/** Les erreurs d'un refus, avec les textes de la saisie d'inscription. */
export const pickerErrors = (record: ErrorRecord): FormErrors => translateErrors([record], { modelKey: StudentRegistrationInput.modelKey })

// flash[:link_invalid] : posé quand un lien de classe n'est plus valable, lu une fois par la page qui suit.
const LINK_INVALID_KEY = "classroom_link_invalid"
export const keepLinkInvalid = (c: AppContext): void => c.var.cookies.session.set(LINK_INVALID_KEY, true)
export function takeLinkInvalid(c: AppContext): boolean {
  const isInvalid = c.var.cookies.session.get(LINK_INVALID_KEY) === true
  c.var.cookies.session.delete(LINK_INVALID_KEY)
  return isInvalid
}

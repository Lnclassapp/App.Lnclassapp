import type { StudentRegistrationInput } from "@lnclass/domain/classroom/dtos/student-registration-input"
import type { StudentRegistrationModel } from "#contracts/classroom/student-registrations.ts"
import { JoinCodePreviewQuery } from "#server/infrastructure/classroom/queries/join-code-preview-query.ts"
import { JoinPreviewQuery } from "#server/infrastructure/classroom/queries/join-preview-query.ts"
import { classPickerModel } from "./class-picker.ts"

type Options = {
  isEntry: boolean
  schoolQ?: string | null | undefined
  /** Déjà dit par le lien qui a amené ici. */
  linkInvalid?: boolean
  rateLimited?: boolean
}

/**
 * La page d'inscription, à l'ouverture comme après un refus. Un lien encore valable garde sa classe ; devenu invalide, il laisse la voie
 * standard et l'alerte. Au-delà du débit, le code n'est pas cherché : ce serait une devinette de plus.
 */
export async function registrationPage(form: StudentRegistrationInput, options: Options): Promise<StudentRegistrationModel> {
  const { isEntry, schoolQ, linkInvalid = false, rateLimited = false } = options
  const { linkToken, joinCode, lastName, firstName, gender, rawContact, arrivalSource, inviteCode } = form
  const preview = await new JoinPreviewQuery().link({ token: linkToken })
  const coded = preview || rateLimited ? null : await new JoinCodePreviewQuery().code({ code: joinCode })
  const found = preview ?? (coded && { classroomName: coded.classroomName, schoolName: coded.schoolLabel })
  return {
    stage: "registration",
    isEntry,
    linkInvalid: linkInvalid || (linkToken !== null && !preview),
    rateLimited,
    link: preview && linkToken ? { token: linkToken, arrivalSource, inviteCode } : null,
    recap: found && { classroomName: found.classroomName, schoolName: found.schoolName },
    values: { last_name: lastName, first_name: firstName, gender, contact: isEntry ? null : rawContact },
    picker: preview ? null : await classPickerModel(form, schoolQ),
    errors: {},
  }
}

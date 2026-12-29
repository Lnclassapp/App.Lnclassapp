import { ClassroomSettingsInput } from "@lnclass/domain/classroom/dtos/classroom-settings-input"
import { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { UpdateClassroom } from "@lnclass/domain/classroom/use-cases/update-classroom"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { ManageSchoolStructurePolicy } from "@lnclass/domain/school/policies/manage-school-structure-policy"
import type { Failure } from "@lnclass/domain/shared/result"
import { ClassroomSettingsBody, type ClassroomSettingsModel } from "#contracts/teams/classroom-settings.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext } from "#server/http/env.ts"
import { translateErrors } from "#server/http/errors.ts"
import { flashOf, forbidden, notFound, sendErrors, sendResult } from "#server/http/responses.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ClassroomSettingsQuery } from "#server/infrastructure/classroom/queries/classroom-settings-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { structureDependencies } from "./structure.ts"

/** La classe d'un établissement : celui de l'adresse pour l'équipe, le sien pour la direction. */
type Target = { actor: Actor; schoolPublicId: string; classroomPublicId: string }

const settingsOf = ({ schoolPublicId, classroomPublicId }: Target) =>
  new ClassroomSettingsQuery().call({ publicId: classroomPublicId, school: { publicId: schoolPublicId } })

/** Ouvrir la fenêtre : la règle des gestes de structure (« + », « − », archivage) garde aussi sa lecture. */
export async function editClassroomSettings(c: AppContext, target: Target): Promise<Response> {
  const school = await new SchoolRepository().findByPublicId({ publicId: target.schoolPublicId })
  if (school === null) return notFound(c)
  return sendResult(c, new ManageSchoolStructurePolicy().call({ actor: target.actor, school }), async () => {
    const settings = await settingsOf(target)
    if (settings === null) return notFound(c)
    const { levelSlug } = settings
    if (settings.isArchived) return { archived: true, levelSlug } satisfies ClassroomSettingsModel
    const { name, prefix, suffix, suffixMax, isFreeName: freeName, maxStudents, headcount } = settings
    return {
      archived: false,
      levelSlug,
      settings: { name, prefix, suffix, suffixMax, freeName, maxStudents, maxStudentsLimit: Classroom.MAX_STUDENTS_LIMIT, headcount },
    } satisfies ClassroomSettingsModel
  })
}

/** saved : le message de succès, propre à chaque espace. Classe archivée entre-temps : message neutre, fenêtre refermée, page relue. */
export async function updateClassroomSettings(c: AppContext, target: Target, saved: (name: string) => string): Promise<Response> {
  const { suffix, max_students: maxStudents } = await readJson(c, ClassroomSettingsBody)
  const dto = new ClassroomSettingsInput({ suffix: suffix ?? null, maxStudents: maxStudents ?? null })
  const useCase = new UpdateClassroom({ ...structureDependencies(), taxonomy: new TaxonomyRepository() })
  const result = await useCase.call({ ...target, dto })
  if (result.ok) return c.json({ flash: flashOf({ notice: saved(result.value.name) }) })
  if (result.code === "forbidden") return forbidden(c)
  if (result.code === "not_found") return notFound(c)
  if (result.errors.base?.includes("archived"))
    return c.json({ flash: flashOf({ info: t("shared.classroom_settings.archived") }), refresh: true }, 422)
  return sendErrors(c, await settingsErrors(result, target))
}

/** Le préfixe et la place de la fin du nom : le message les cite. L'effectif sous verrou vient déjà avec son erreur. */
async function settingsErrors({ code, errors }: Failure, target: Target): Promise<Record<string, string[]>> {
  if (Object.keys(errors).length === 0) return { base: [t(`errors.codes.${code}`)] }
  // Le use case a jugé la saisie, donc la classe existe : elle est de l'établissement et de l'année en cours.
  const settings = errors.suffix ? await settingsOf(target) : null
  const suffix = errors.suffix?.map((entry) => ({
    ...(typeof entry === "string" ? { code: entry } : entry),
    ...(settings && { prefix: settings.prefix, count: settings.suffixMax }),
  }))
  return translateErrors([{ ...errors, ...(suffix && { suffix }) }], { modelKey: ClassroomSettingsInput.modelKey })
}

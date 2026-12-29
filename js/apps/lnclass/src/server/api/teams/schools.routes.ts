import { databaseTransaction, db } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { SchoolInput } from "@lnclass/domain/school/dtos/school-input"
import { SchoolCode } from "@lnclass/domain/school/entities/school-code"
import { ManageSchoolPolicy } from "@lnclass/domain/school/policies/manage-school-policy"
import { RegenerateCodesInBulkPolicy } from "@lnclass/domain/school/policies/regenerate-codes-in-bulk-policy"
import { DeactivateSchool } from "@lnclass/domain/school/use-cases/deactivate-school"
import { DeleteSchool } from "@lnclass/domain/school/use-cases/delete-school"
import { UpdateSchool } from "@lnclass/domain/school/use-cases/update-school"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { ClassroomCardModel } from "#contracts/teams/classroom-archivals.ts"
import {
  CRM_FILTERS,
  type EditSchoolModel,
  SCHOOL_FILTERS,
  SchoolBody,
  type SchoolConfirmationModel,
  type SchoolFiltersModel,
  type SchoolHeaderModel,
  type SchoolModel,
  type SchoolsModel,
} from "#contracts/teams/schools.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import { baseUrl } from "#server/http/client.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound, sendResult } from "#server/http/responses.ts"
import { AssignableMembersQuery } from "#server/infrastructure/crm/queries/assignable-members-query.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { JoinRequestsQuery } from "#server/infrastructure/school/queries/join-requests-query.ts"
import { LevelClassroomsQuery } from "#server/infrastructure/school/queries/level-classrooms-query.ts"
import {
  type SchoolDetail,
  type SchoolDetailClassroomRow,
  SchoolDetailQuery,
} from "#server/infrastructure/school/queries/school-detail-query.ts"
import { SchoolOptionsQuery } from "#server/infrastructure/school/queries/school-options-query.ts"
import { SchoolsQuery } from "#server/infrastructure/school/queries/schools-query.ts"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { schoolStaffBlock } from "./school-staff-block.ts"
import { done } from "./taxonomy.ts"

const ME = "me"

const dependencies = () => ({
  schools: new SchoolRepository(),
  auditLog: new AuditLogRepository(),
  policy: new ManageSchoolPolicy(),
  transaction: databaseTransaction,
  clock: systemClock,
})
const schoolOf = (publicId: string) => new SchoolsQuery().find({ publicId })
const canManageCrm = (actor: Actor): boolean => new ManageCrmPolicy().call({ actor }).ok
const canRegenerateCodes = (actor: Actor): boolean => new RegenerateCodesInBulkPolicy().call({ actor }).ok
const drenaOptions = async () => (await new SchoolOptionsQuery().drenas()).map(({ publicId, name }) => ({ publicId, name }))
const materialsOf = (materials: readonly { name: string; category: string }[]) =>
  materials.map(({ name, category }) => ({ name, category }))

function filtersOf(c: AppContext, withCrm: boolean): SchoolFiltersModel {
  const names = withCrm ? [...SCHOOL_FILTERS, ...CRM_FILTERS] : SCHOOL_FILTERS
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = c.req.queries(name)?.at(-1)
      return value === undefined ? [] : [[name, value]]
    }),
  )
}

/** « me » est le membre connecté ; l'adresse garde « me », la requête reçoit son public_id. */
async function ownerOf(owner: string | undefined, { userId }: Actor): Promise<string | null> {
  if (owner !== ME) return owner ?? null
  const user = await db().selectFrom("users").select("public_id").where("id", "=", userId).executeTakeFirst()
  return user?.public_id ?? null
}

const headerOf = (c: AppContext, actor: Actor, school: SchoolDetail): SchoolHeaderModel => ({
  publicId: school.publicId,
  name: school.name,
  sigle: school.sigle,
  drenaName: school.drenaName,
  schoolType: school.schoolType,
  cycle: school.cycle,
  status: school.status,
  nationalCode: school.nationalCode,
  code: {
    schoolCode: SchoolCode.display(school.schoolCode),
    inviteUrl: `${baseUrl(c)}/i/${school.teamInviteToken}`,
    rotatedAt: school.schoolCodeRotatedAt,
  },
  canRegenerateCodes: canRegenerateCodes(actor),
})

/** Le lien d'une classe archivée, ou d'un établissement qui n'est pas actif, n'ouvre rien : il ne part pas. */
const cardOf =
  (c: AppContext, isActive: boolean) =>
  ({ linkToken, ...row }: SchoolDetailClassroomRow): ClassroomCardModel => ({
    ...row,
    joinUrl: isActive && row.status !== "archived" ? `${baseUrl(c)}/c/${linkToken}` : null,
  })

export default (router: Router): void => {
  router.get("/api/teams/schools", team(), async (c) => {
    const { actor } = c.var
    const withCrm = canManageCrm(actor)
    const filters = filtersOf(c, withCrm)
    const { drena, school_type: schoolType, cycle, status, search, stage, owner } = filters
    const { rows, totalCount, page, pages, crm } = await new SchoolsQuery().call({
      drena: drena ?? null,
      schoolType: schoolType ?? null,
      cycle: cycle ?? null,
      status: status ?? null,
      search: search ?? null,
      stage: stage ?? null,
      owner: await ownerOf(owner, actor),
      withCrm,
      page: c.req.queries("page")?.at(-1) ?? null,
    })
    return c.json<SchoolsModel>({
      filters,
      canManageCrm: withCrm,
      canRegenerateCodes: canRegenerateCodes(actor),
      drenas: await drenaOptions(),
      owners: withCrm ? (await new AssignableMembersQuery().call()).map(({ publicId, name }) => ({ publicId, name })) : [],
      schools: rows.map((row) => ({
        publicId: row.publicId,
        name: row.name,
        sigle: row.sigle,
        drenaName: row.drenaName,
        schoolType: row.schoolType,
        cycle: row.cycle,
        status: row.status,
        classroomsCount: row.classroomsCount,
        teachersCount: row.teachersCount,
        crm: crm.get(row.publicId) ?? null,
      })),
      totalCount,
      page,
      pages,
      schoolYear: SchoolYear.current(toCalendarDate(systemClock.now())),
    })
  })

  // « /teams/schools/new » n'existe pas : il arrive ici comme un public_id inconnu, donc 404.
  router.get("/api/teams/schools/:public_id", team(), async (c) => {
    const { actor } = c.var
    const publicId = c.req.param("public_id")
    const detail = await new SchoolDetailQuery().call({ publicId, archives: c.req.queries("archives")?.at(-1) === "1" })
    const school = detail && (await new SchoolRepository().findByPublicId({ publicId }))
    if (!school) return notFound(c)

    const card = cardOf(c, detail.status === "active")
    return c.json<SchoolModel>({
      school: headerOf(c, actor, detail),
      schoolYear: detail.schoolYear,
      classroomsCount: detail.classroomsCount,
      levelClassrooms: (await new LevelClassroomsQuery().call({ publicId }))?.rows ?? [],
      levels: detail.levels.map((level) => ({ ...level, classrooms: level.classrooms.map(card), archived: level.archived.map(card) })),
      archivesShown: detail.archivesShown,
      staff: await schoolStaffBlock(actor, school),
      joinRequests: (await new JoinRequestsQuery().forSchool({ schoolPublicId: publicId })).map(({ materials, ...request }) => ({
        ...request,
        materials: materialsOf(materials),
      })),
      teachers: detail.teachers.map(({ materials, ...teacher }) => ({ ...teacher, materials: materialsOf(materials) })),
      canManageCrm: canManageCrm(actor),
    })
  })

  router.get("/api/teams/schools/:public_id/edit", team(), async (c) => {
    const school = await schoolOf(c.req.param("public_id"))
    if (school === null) return notFound(c)
    return c.json<EditSchoolModel>({
      publicId: school.publicId,
      values: {
        drena_public_id: school.drenaPublicId,
        name: school.name,
        sigle: school.sigle ?? "",
        school_type: school.schoolType,
        status: school.status,
        cycle: school.cycle,
        national_code: school.nationalCode ?? "",
      },
      drenas: await drenaOptions(),
    })
  })

  router.on(["PATCH", "PUT"], "/api/teams/schools/:public_id", team(), async (c) => {
    const body = await readJson(c, SchoolBody)
    const dto = new SchoolInput({
      drenaPublicId: body.drena_public_id,
      name: body.name,
      sigle: body.sigle,
      schoolType: body.school_type,
      status: body.status,
      cycle: body.cycle,
      nationalCode: body.national_code,
    })
    const update = new UpdateSchool({ ...dependencies(), drenas: new DrenaRepository() })
    const result = await update.call({ actor: c.var.actor, publicId: c.req.param("public_id"), dto })
    return sendResult(c, result, ({ name }) => done(c, t("teams.schools.update.done", { name })), { input: dto })
  })

  // Un établissement déjà inactif n'a rien à désactiver.
  router.get("/api/teams/schools/:public_id/deactivation", team(), async (c) => {
    const school = await schoolOf(c.req.param("public_id"))
    if (school === null || school.status === "inactive") return notFound(c)
    return c.json<SchoolConfirmationModel>({ publicId: school.publicId, name: school.name })
  })

  router.get("/api/teams/schools/:public_id/deletion", team(), async (c) => {
    const school = await schoolOf(c.req.param("public_id"))
    if (school === null) return notFound(c)
    return c.json<SchoolConfirmationModel>({ publicId: school.publicId, name: school.name })
  })

  router.patch("/api/teams/schools/:public_id/deactivate", team(), async (c) => {
    const result = await new DeactivateSchool(dependencies()).call({ actor: c.var.actor, publicId: c.req.param("public_id") })
    return sendResult(c, result, ({ name }) => done(c, t("teams.schools.deactivate.done", { name })))
  })

  // Refus d'un établissement utilisé : rien n'est supprimé, la confirmation se referme et la liste se relit.
  router.delete("/api/teams/schools/:public_id", team(), async (c) => {
    const result = await new DeleteSchool(dependencies()).call({ actor: c.var.actor, publicId: c.req.param("public_id") })
    if (!result.ok && result.code === "conflict")
      return c.json({ flash: flashOf({ alert: t("teams.schools.destroy.referenced") }), refresh: true }, 422)
    return sendResult(c, result, () => done(c, t("teams.schools.destroy.done")))
  })
}

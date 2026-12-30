import { databaseTransaction } from "@lnclass/db"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { School } from "@lnclass/domain/school/entities/school"
import { Staff } from "@lnclass/domain/school/entities/staff"
import { RemoveSchoolStaffPolicy } from "@lnclass/domain/school/policies/remove-school-staff-policy"
import { RestoreSchoolStaffPolicy } from "@lnclass/domain/school/policies/restore-school-staff-policy"
import { SetStaffPositionPolicy } from "@lnclass/domain/school/policies/set-staff-position-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { ErrorCode } from "@lnclass/domain/shared/result"
import type { SchoolStaffBlockModel, SchoolStaffRowModel } from "#contracts/teams/school-staff-members.ts"
import type { ArchivedStaffRow } from "#contracts/teams/school-staff-restorations.ts"
import { t } from "#i18n/server.ts"
import type { AppContext } from "#server/http/env.ts"
import { flashOf } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolStaffQuery } from "#server/infrastructure/school/queries/school-staff-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { StaffRepository } from "#server/infrastructure/school/repositories/staff-repository.ts"

/**
 * « Direction » et « Directions retirées » de la fiche. Le menu ⋮ d'une ligne est la RemoveSchoolStaffPolicy évaluée sur elle et la
 * SetStaffPositionPolicy, « Restaurer » la RestoreSchoolStaffPolicy : jamais une règle recopiée dans l'écran.
 */
export async function schoolStaffBlock(actor: Actor, school: School & { id: number }): Promise<SchoolStaffBlockModel> {
  const query = new SchoolStaffQuery()
  const schoolId = school.id
  const [staff, archived] = [await query.activeFor({ schoolId }), await query.archived({ schoolId })]
  const policy = new RemoveSchoolStaffPolicy()
  const now = systemClock.now()
  const isRemovable = (target: { schoolId: number; userId: number }) => policy.call({ actor, school, target, actorStaff: null, now }).ok
  return {
    // Des contraintes de la base ferment les listes de fonctions, de voies d'arrivée et de genres.
    staff: staff.map(({ userId, publicId, name, joinedAt, position, joinedVia }) => ({
      publicId,
      name,
      joinedAt,
      position: position as SchoolStaffRowModel["position"],
      joinedVia: joinedVia as SchoolStaffRowModel["joinedVia"],
      isViewer: false,
      removable: isRemovable({ schoolId, userId }),
    })),
    byCodeCount: await query.byCodeCount({ schoolId }),
    codeCap: Staff.CODE_CAP,
    archived: archived.map(({ publicId, name, gender, archivedByName, archivedAt, deletionDueAt }) => ({
      publicId,
      name,
      gender: gender as ArchivedStaffRow["gender"],
      archivedByName,
      archivedAt,
      deletionDueAt,
    })),
    canRestore: new RestoreSchoolStaffPolicy().call({ actor }).ok,
    canChangePosition: new SetStaffPositionPolicy().call({ actor }).ok,
  }
}

/** Ce que demandent les trois gestes sur une direction. */
export const staffDependencies = () => ({
  staff: new StaffRepository(),
  users: new UserRepository(),
  auditLog: new AuditLogRepository(),
  transaction: databaseTransaction,
  clock: systemClock,
})

/** La cible doit être une direction de l'établissement de l'adresse : sinon null, comme un compte inconnu. */
export async function findStaff(schoolPublicId: string, publicId: string): Promise<{ school: School; target: Staff } | null> {
  const school = await new SchoolRepository().findByPublicId({ publicId: schoolPublicId })
  const target = school && (await new StaffRepository().findByPublicId({ publicId }))
  return target && target.schoolId === school.id ? { school, target } : null
}

/** Un refus se dit dans une notification, avec les motifs du bloc « Direction » ; rien d'autre ne bouge. */
export function refuseStaff(c: AppContext, code: ErrorCode): Response {
  const message = t(`shared.school_staff.${code}`)
  return c.json({ flash: flashOf({ alert: message }) }, code === "forbidden" ? 403 : 404)
}

import { databaseTransaction } from "@lnclass/db"
import { SchoolJoinInput } from "@lnclass/domain/school/dtos/school-join-input"
import { JoinSchoolWithCodePolicy } from "@lnclass/domain/school/policies/join-school-with-code-policy"
import { JoinSchoolWithCode } from "@lnclass/domain/school/use-cases/join-school-with-code"
import { systemClock } from "@lnclass/domain/shared/clock"
import { SchoolJoinBody } from "#contracts/identity/pending-school-joins.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext } from "#server/http/env.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { InviteLinkRepository } from "#server/infrastructure/identity/repositories/invite-link-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { TeacherMaterialRepository } from "#server/infrastructure/identity/repositories/teacher-material-repository.ts"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { JoinRequestRepository } from "#server/infrastructure/school/repositories/join-request-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { TeacherDepartureRepository } from "#server/infrastructure/school/repositories/teacher-departure-repository.ts"
import { withSchoolDrena } from "../classroom/school-search-field.ts"

/** Rejoindre un établissement : l'écran d'attente, « Mes établissements » et le lien ouvert connecté appellent le même use case. */
export const joinSchool = () =>
  new JoinSchoolWithCode({
    schools: new SchoolRepository(),
    drenas: new DrenaRepository(),
    departures: new TeacherDepartureRepository(),
    joinRequests: new JoinRequestRepository(),
    inviteLinks: new InviteLinkRepository(),
    sessions: new SessionRepository(),
    auditLog: new AuditLogRepository(),
    policy: new JoinSchoolWithCodePolicy(),
    transaction: databaseTransaction,
    clock: systemClock,
    teacherMaterials: new TeacherMaterialRepository(),
    eventLog: new EventLogRepository(),
  })

/** L'établissement choisi dans le champ de recherche ; la DRENA vient de lui, jamais du client. */
export async function schoolJoinInput(c: AppContext): Promise<SchoolJoinInput> {
  const { school_public_id: schoolPublicId = null } = await readJson(c, SchoolJoinBody)
  return new SchoolJoinInput(await withSchoolDrena({ schoolPublicId }))
}

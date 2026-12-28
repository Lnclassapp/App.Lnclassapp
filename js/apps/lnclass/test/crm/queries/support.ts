import type { CrmAccountsTable, CrmFollowUpsTable, CrmInteractionsTable, UsersTable } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { Insertable } from "kysely"
import { assignment, exerciseWith, publishedEssential, session } from "../../assessment/queries/support.ts"
import { DAY, shift } from "../../communication/queries/support.ts"

export { badge, done, gap } from "../../assessment/queries/support.ts"
export {
  classroom,
  database,
  HOUR,
  pick,
  queriesOf,
  school,
  schoolAdmin,
  student,
  teacher,
  teamMember,
  update,
} from "../../communication/queries/support.ts"
export { assignment, exerciseWith, publishedEssential, session }

/** Le jour lu par les requêtes ; l'année scolaire de la fabrique, 2026-2027. */
export const TODAY = "2026-11-18"
const NOON = new Date(`${TODAY}T12:00:00Z`)
export const daysAgo = (days: number): Date => shift(NOON, -days * DAY)
export const dayOf = (days: number): string => daysAgo(-days).toISOString().slice(0, 10)

export const account = (schoolId: number, attributes: Partial<Insertable<CrmAccountsTable>> = {}) =>
  create("crm_accounts", { school_id: schoolId, stage: "prospect", ...attributes })

export const interaction = (schoolId: number, attributes: Partial<Insertable<CrmInteractionsTable>> = {}) =>
  create("crm_interactions", { school_id: schoolId, kind: "call", occurred_at: daysAgo(1), outcome: "neutral", ...attributes })

/** Une relance ouverte, échue hier. */
export const followUp = (schoolId: number, assigneeId: number, attributes: Partial<Insertable<CrmFollowUpsTable>> = {}) =>
  create("crm_follow_ups", {
    school_id: schoolId,
    assignee_id: assigneeId,
    due_on: dayOf(-1),
    reason: "Rappeler",
    ...(attributes.status === "done" && { done_at: NOON, done_by_id: assigneeId }),
    ...attributes,
  })

export const contact = (schoolId: number, full_name: string, position: string, attributes: { archived_at?: Date; phone?: string } = {}) =>
  create("crm_contacts", { school_id: schoolId, full_name, position, ...attributes })

/** Un élève placé dans la classe, sa classe principale. */
export async function pupil(
  classroomId: number,
  { joinedAt = daysAgo(1), leftAt, ...attributes }: { joinedAt?: Date; leftAt?: Date } & Partial<Insertable<UsersTable>> = {},
) {
  const user = await create("users", attributes)
  await create("classroom_students", {
    classroom_id: classroomId,
    student_id: user.id,
    primary: true,
    joined_via: "standard",
    joined_at: joinedAt,
    left_at: leftAt ?? null,
  })
  return user
}

/** L'exercice commencé ce jour-là par l'élève. */
export const exercised = async (studentId: number, days: number) =>
  session(studentId, (await exerciseWith()).id, { started_at: daysAgo(days) })

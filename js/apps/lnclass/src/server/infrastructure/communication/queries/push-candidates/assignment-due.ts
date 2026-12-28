import { sql } from "@lnclass/db"
import { SheetKind, type SheetKindName } from "@lnclass/domain/classroom/entities/sheet-kind"
import { PushCandidate, type PushVariables } from "@lnclass/domain/communication/entities/push-candidate"
import type { PushMotiveKey } from "@lnclass/domain/communication/entities/push-motive"
import type { PushCandidatesPort } from "@lnclass/domain/communication/ports/push-candidates-port"
import { addDays, type CalendarDate, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { SqlBool } from "kysely"
import {
  audiences,
  handedIn,
  memberships,
  publishedAssignments,
  type Sheet,
  type SheetRow,
  sheetFor,
  sheetKey,
  sheetsByClassroom,
  sheetUrl,
} from "./assigned-sheets.ts"
import { Subscribers } from "./subscribers.ts"

const EVENING = 20 * 3_600_000

/** { classroomId => les envois dont l'échéance la plus proche est demain }. */
async function sheetsDue(classroomIds: readonly number[], tomorrow: CalendarDate): Promise<Map<number, Sheet<SheetRow>[]>> {
  const rows = await publishedAssignments(classroomIds)
    .where(
      sql<SqlBool>`COALESCE(classroom_assignments.batch_public_id, classroom_assignments.public_id) IN (
        SELECT COALESCE(due.batch_public_id, due.public_id) FROM classroom_assignments due
        WHERE due.status = 'active' AND due.due_on = ${tomorrow})`,
    )
    .select("classroom_assignments.due_on as dueOn")
    .execute()
  const isDue = (sheet: { dueOn: CalendarDate | null }[]): boolean => sheet.flatMap((row) => row.dueOn ?? []).sort()[0] === tomorrow
  return new Map([...sheetsByClassroom(rows)].map(([id, sheets]) => [id, sheets.filter(isDue)]))
}

/**
 * Motif assignment_due : feuille de 3 exercices ou plus de la classe principale de l'élève, à rendre demain (date d'Abidjan, à
 * UTC+0), pas encore rendue. Un nombre fixe de lectures.
 */
export class AssignmentDue implements PushCandidatesPort {
  protected readonly kind: SheetKindName = "devoirs"
  protected readonly motive: PushMotiveKey = "assignment_due"
  protected variables(material: string, _count: number): PushVariables {
    return { material }
  }

  async for({ now, userIds = null }: { now: Date; userIds?: readonly number[] | null }): Promise<PushCandidate[]> {
    const today = toCalendarDate(now)
    const studentIds = await Subscribers.userIds(userIds)
    const members = await memberships(studentIds)
    if (members.length === 0) return []

    const sheets = await sheetsDue([...new Set(members.map((member) => member.classroomId))], addDays(today, 1))
    const isHandedIn = await handedIn(studentIds, sheets)
    const audienceOf = await audiences(members, today)
    const validUntil = new Date(startOfDay(today).getTime() + EVENING)
    return members.flatMap(({ studentId, classroomId }) =>
      (sheets.get(classroomId) ?? []).flatMap((all) => {
        const sheet = sheetFor(all, audienceOf.get(studentId) ?? [])
        if (!sheet || SheetKind.for(sheet.length) !== this.kind || isHandedIn(studentId, sheet)) return []
        const key = sheetKey(sheet)
        return [
          new PushCandidate({
            userId: studentId,
            motive: this.motive,
            objectKey: `${this.motive}:${key}`,
            url: sheetUrl(key),
            variables: this.variables(sheet[0].materialName, sheet.length),
            validUntil,
          }),
        ]
      }),
    )
  }
}

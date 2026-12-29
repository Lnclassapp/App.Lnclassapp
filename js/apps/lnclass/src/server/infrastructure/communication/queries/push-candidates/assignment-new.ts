import { PushCandidate } from "@lnclass/domain/communication/entities/push-candidate"
import type { PushCandidatesPort } from "@lnclass/domain/communication/ports/push-candidates-port"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import {
  audiences,
  handedIn,
  memberships,
  publishedAssignments,
  sheetFor,
  sheetKey,
  sheetsByClassroom,
  sheetUrl,
} from "./assigned-sheets.ts"
import { Subscribers } from "./subscribers.ts"

/** Ce que la cadence retient un soir part encore le lendemain (AssignmentPace). */
const WINDOW = 48 * 3_600_000

/**
 * Motif assignment_new : exercices donnés depuis moins de 48 h à la classe principale de l'élève (de son niveau), pas encore tous
 * rendus ; seuls ceux qui restent à faire se comptent. Un envoi de plusieurs exercices ne fait qu'un candidat.
 */
export class AssignmentNew implements PushCandidatesPort {
  async for({ now, userIds = null }: { now: Date; userIds?: readonly number[] | null }): Promise<PushCandidate[]> {
    const studentIds = await Subscribers.userIds(userIds)
    const members = await memberships(studentIds)
    if (members.length === 0) return []

    const recent = await publishedAssignments([...new Set(members.map((member) => member.classroomId))])
      .where("classroom_assignments.assigned_at", ">=", new Date(now.getTime() - WINDOW))
      .where("classroom_assignments.assigned_at", "<=", now)
      .select("classroom_assignments.assigned_at as assignedAt")
      .execute()
    if (recent.length === 0) return []

    const sheets = sheetsByClassroom(recent)
    const isHandedIn = await handedIn(studentIds, sheets)
    const audienceOf = await audiences(members, toCalendarDate(now))
    return members.flatMap(({ studentId, classroomId }) =>
      (sheets.get(classroomId) ?? []).flatMap((all) => {
        const sheet = sheetFor(all, audienceOf.get(studentId) ?? [])
        if (!sheet) return []
        const left = sheet.filter((row) => !isHandedIn(studentId, [row]))
        if (left.length === 0) return []
        const key = sheetKey(sheet)
        return [
          new PushCandidate({
            userId: studentId,
            motive: "assignment_new",
            objectKey: `assignment_new:${key}`,
            url: sheetUrl(key),
            variables: { material: sheet[0].materialName, count: left.length },
            validUntil: new Date(Math.min(...sheet.map((row) => row.assignedAt.getTime())) + WINDOW),
          }),
        ]
      }),
    )
  }
}

import { UserActivityLabel } from "@lnclass/domain/analytics/entities/user-activity-label"
import type { UserInterview } from "@lnclass/domain/analytics/entities/user-interview"
import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { ShowUser, type ShowUserValue } from "@lnclass/domain/analytics/use-cases/show-user"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Result } from "@lnclass/domain/shared/result"
import type { UserInterviewModel, UserSheetModel } from "#contracts/teams/cockpit/users.ts"
import { UserInterviewRepository } from "#server/infrastructure/analytics/repositories/user-interview-repository.ts"
import { UserNameRepository } from "#server/infrastructure/analytics/repositories/user-name-repository.ts"
import { UserUsageReadRepository } from "#server/infrastructure/analytics/repositories/user-usage-read-repository.ts"
import { guarded } from "./base.ts"

/** La fiche d'une personne, pour sa page et après un suivi refusé ; null si la lecture échoue (500, signalé). */
export const loadSheet = (input: { actor: Actor; publicId: string; today: CalendarDate }): Promise<Result<ShowUserValue> | null> =>
  guarded("cockpit_user_sheet", () =>
    new ShowUser({
      users: new UserUsageReadRepository(),
      interviews: new UserInterviewRepository(),
      names: new UserNameRepository(),
      policy: new ReadCockpitPolicy(),
    }).call(input),
  )

/** Sans identifiant interne ni marqueur masqué du journal. */
export function toSheet({ usage, interview, events, editorName, viewerName }: ShowUserValue): UserSheetModel {
  const { userId: _, interviewState: __, ...shown } = usage
  return {
    usage: shown,
    interview: interview && toInterview(interview),
    editorName,
    viewerName,
    events: events.flatMap(({ name, occurredAt }) => {
      const key = UserActivityLabel.key(name)
      return key === null ? [] : [{ key, at: occurredAt.toISOString() }]
    }),
  }
}

const toInterview = ({ state, notes, contactedAt, interviewedAt, updatedAt }: UserInterview): UserInterviewModel => ({
  state,
  notes,
  contactedAt: contactedAt?.toISOString() ?? null,
  interviewedAt: interviewedAt?.toISOString() ?? null,
  updatedAt: updatedAt?.toISOString() ?? null,
})

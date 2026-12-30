import type { TeacherGettingStartedFacts } from "@lnclass/domain/classroom/entities/teacher-getting-started"
import { TeacherToday, type TeacherTodayGesture } from "@lnclass/domain/classroom/entities/teacher-today"
import type { TeacherGuidanceReadPort } from "@lnclass/domain/classroom/ports/teacher-guidance-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { TeacherGettingStartedQuery } from "../queries/teacher-getting-started-query.ts"
import { TeacherTodayQuery } from "../queries/teacher-today-query.ts"

type Scope = { teacherId: number; schoolId: number; today: CalendarDate }

/** Lit les faits de l'accueil enseignant, puis laisse le domaine décider des gestes. */
export class TeacherGuidanceReadRepository implements TeacherGuidanceReadPort {
  readonly #todayQuery: Pick<TeacherTodayQuery, "call">
  readonly #startQuery: Pick<TeacherGettingStartedQuery, "call">

  constructor({
    todayQuery = new TeacherTodayQuery(),
    startQuery = new TeacherGettingStartedQuery(),
  }: {
    todayQuery?: Pick<TeacherTodayQuery, "call">
    startQuery?: Pick<TeacherGettingStartedQuery, "call">
  } = {}) {
    this.#todayQuery = todayQuery
    this.#startQuery = startQuery
  }

  async today(scope: Scope): Promise<readonly TeacherTodayGesture[]> {
    return TeacherToday.gestures({ classrooms: await this.#todayQuery.call(scope), today: scope.today })
  }

  gettingStarted(scope: Scope): Promise<TeacherGettingStartedFacts> {
    return this.#startQuery.call(scope)
  }
}

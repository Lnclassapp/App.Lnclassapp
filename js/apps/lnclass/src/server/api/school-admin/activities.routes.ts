import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import pg from "pg"
import type { ActivityEventModel, ActivityModel, ActivityTeacher } from "#contracts/school-admin/activities.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { isOutage } from "#server/infrastructure/assessment/repositories/essential-read-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { type SchoolActivityEvent, SchoolActivityQuery } from "#server/infrastructure/school/queries/school-activity-query.ts"
import { ownSchool } from "./base.ts"

/** « Activité récente », lue après la page. Une panne de la base est signalée et n'emporte que ce morceau ; toute autre erreur remonte. */
export default (router: Router): void => {
  router.get("/api/school-admin/activity", roles("school_admin"), ownSchool, async (c) => {
    const now = systemClock.now()
    try {
      const events = await new SchoolActivityQuery().call({ schoolId: c.var.schoolId, now })
      return c.json({ today: toCalendarDate(now), events: events.map(eventModel) } satisfies ActivityModel)
    } catch (error) {
      if (!(error instanceof pg.DatabaseError || isOutage(error))) throw error
      errorReporter.report(error, { handled: true })
      return c.json({ error: "unavailable" }, 503)
    }
  })
}

/** La lecture remplit les champs de chaque genre ; ceux d'un autre genre valent null. */
function eventModel(event: SchoolActivityEvent): ActivityEventModel {
  const { kind, at } = event
  if (kind === "teacher_joined") return { kind, at, teacher: teacherModel(event) }
  const classroom = { publicId: event.classroomPublicId ?? "", name: event.classroomName ?? "" }
  if (kind === "assignment") return { kind, at, teacher: teacherModel(event), exerciseTitle: event.exerciseTitle ?? "", classroom }
  return { kind, at, firstName: event.studentFirstName ?? "", lastInitial: event.studentLastInitial ?? "", classroom }
}

const teacherModel = ({ teacherAnonymized, teacherGender, teacherLastName }: SchoolActivityEvent): ActivityTeacher =>
  teacherAnonymized || teacherGender === null || teacherLastName === null ? null : { gender: teacherGender, lastName: teacherLastName }

import { FollowAssignmentPolicy } from "@lnclass/domain/classroom/policies/follow-assignment-policy"
import { ReadClassroomPolicy } from "@lnclass/domain/classroom/policies/read-classroom-policy"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type ClassroomModel, ClassroomQueryParams, type ClassroomRoster } from "#contracts/classroom/classrooms.ts"
import { accountPhotoUrl } from "#server/api/identity/account-photo-url.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { HOME_PATHS } from "#server/http/paths.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { ClassroomGapsQuery } from "#server/infrastructure/assessment/queries/classroom-gaps-query.ts"
import { ClassroomHeaderQuery } from "#server/infrastructure/classroom/queries/classroom-header-query.ts"
import { ClassroomOverviewQuery, type Overview } from "#server/infrastructure/classroom/queries/classroom-overview-query.ts"
import { linkModel } from "./classroom-link.ts"

export default (router: Router): void => {
  router.get("/api/classrooms/:public_id", roles("teacher", "team"), async (c) => {
    const { actor } = c.var
    const publicId = c.req.param("public_id")
    const classroom = await new ClassroomHeaderQuery().call({ publicId })
    // Une classe archivée n'a plus de page ; elle se restaure depuis le menu ⋮ de l'établissement (ADR-0088).
    if (classroom === null || classroom.status === "archived") return notFound(c)

    return sendResult(
      c,
      new ReadClassroomPolicy().call({ actor, classroom }),
      async ({ showRoster }): Promise<Response | ClassroomModel> => {
        const { q: search, badge, state } = readQuery(c, ClassroomQueryParams)
        // La recherche filtre la liste déjà accordée par la policy, jamais plus ; les comptes suivent FollowAssignmentPolicy (ADR-0072).
        const overview = await new ClassroomOverviewQuery().call({
          publicId,
          showRoster,
          search,
          badge,
          state,
          showFollowUp: new FollowAssignmentPolicy().classroomAccess({ actor, classroom }).ok,
          teacherId: actor.isTeacher ? actor.userId : null,
        })
        if (overview === null) return notFound(c)
        const courseSlugs = overview.courses.map(({ slug }) => slug)
        const gaps = await new ClassroomGapsQuery().summary({ classroomPublicId: publicId, showRoster, courseSlugs })
        return {
          publicId,
          name: classroom.name,
          backHref: actor.isTeam ? `/teams/schools/${classroom.schoolPublicId}` : HOME_PATHS.teacher_home,
          schoolLabel: overview.schoolSigle?.trim() ? overview.schoolSigle : classroom.schoolName,
          schoolYear: classroom.schoolYear,
          studentsCount: classroom.activeStudentsCount,
          sessionDays: overview.sessionDays,
          link: linkModel(c, classroom, actor),
          noMaterial: overview.noMaterial,
          today: toCalendarDate(systemClock.now()),
          assignments: overview.assignments.map(({ publicId, exerciseTitle, exerciseType, materialName, materialSlug, dueOn, counts }) => ({
            publicId,
            exerciseTitle,
            exerciseType,
            materialName,
            materialSlug,
            dueOn,
            counts: counts && { done: counts.done, pending: counts.pending },
          })),
          gaps: gaps ?? [],
          roster: classroom.activeStudentsCount === 0 ? null : rosterModel(overview, search),
        }
      },
    )
  })
}

/** La ligne d'un élève ne porte ni sa note, ni son numéro : la page ne les montre plus. */
const rosterModel = (overview: Overview, search: string): ClassroomRoster | null =>
  overview.students && {
    students: overview.students.map(({ publicId, displayName, photoVersion, lateCount, assignedCount }) => ({
      publicId,
      displayName,
      photoUrl: accountPhotoUrl(publicId, photoVersion),
      lateCount,
      assignedCount,
    })),
    search,
    badge: overview.badgeFilter,
    state: overview.stateFilter,
    lateTotal: overview.lateTotal,
    upToDateTotal: overview.upToDateTotal,
    notYetTotal: overview.notYetTotal ?? 0,
    newCount: overview.newStudentsCount ?? 0,
  }

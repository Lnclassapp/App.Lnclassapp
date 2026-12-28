import { ManageStudyRoomPilotPolicy } from "@lnclass/domain/classroom/policies/manage-study-room-pilot-policy"
import type { ReferentialModel } from "#contracts/teams/referentials.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { TeamHomeQuery } from "#server/infrastructure/catalog/queries/team-home-query.ts"
import { IllustrationLibraryQuery } from "#server/infrastructure/communication/queries/illustration-library-query.ts"
import { SchoolHolidayRepository } from "#server/infrastructure/school/repositories/school-holiday-repository.ts"

export default (router: Router): void => {
  router.get("/api/teams/referential", team(), async (c) => {
    const { drenasCount, levels, seriesCount, materialsCount, classroomPlanTotal } = await new TeamHomeQuery().call()
    const illustrationsCount = await new IllustrationLibraryQuery().count()
    const holidays = await new SchoolHolidayRepository().all()
    return c.json<ReferentialModel>({
      drenasCount,
      levels,
      seriesCount,
      materialsCount,
      classroomPlanTotal,
      illustrationsCount,
      holidays: holidays.map(({ publicId, label, startsOn, endsOn }) => ({ publicId, label, startsOn, endsOn })),
      canManagePilot: new ManageStudyRoomPilotPolicy().call({ actor: c.var.actor }).ok,
    })
  })
}

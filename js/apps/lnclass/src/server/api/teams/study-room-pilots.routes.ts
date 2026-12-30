import { ManageStudyRoomPilotPolicy } from "@lnclass/domain/classroom/policies/manage-study-room-pilot-policy"
import { UpdateStudyRoomPilot } from "@lnclass/domain/classroom/use-cases/update-study-room-pilot"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { PilotBody, PilotQuery, type StudyRoomPilotsModel } from "#contracts/teams/study-room-pilots.ts"
import { t } from "#i18n/server.ts"
import { readJson, readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { StudyRoomScreensQuery } from "#server/infrastructure/classroom/queries/study-room-screens-query.ts"
import { StudyRoomPilotRepository } from "#server/infrastructure/classroom/repositories/study-room-pilot-repository.ts"

const PATH = "/teams/study-room-pilot"
/** Toute autre valeur est refusée par le use case. */
const enabledOf = (value: string | undefined): boolean | null => (value === "1" ? true : value === "0" ? false : null)

export default (router: Router): void => {
  router.get(`/api${PATH}`, team(), (c) =>
    sendResult(c, new ManageStudyRoomPilotPolicy().call({ actor: c.var.actor }), async (): Promise<StudyRoomPilotsModel> => {
      const { school: asked = "" } = readQuery(c, PilotQuery)
      const school = isBlank(asked) ? null : asked
      const query = new StudyRoomScreensQuery()
      const levels = await query.pilotLevels()
      const schools = await query.pilotSchools()
      const classrooms = school === null ? [] : await query.pilotClassrooms(school)
      return {
        levels: levels.map((level) => ({ key: level.slug, name: level.name, enabled: level.study_room_pilot, enabledByLevel: false })),
        schools: schools.map(({ public_id, name }) => ({ publicId: public_id, name })),
        school,
        classrooms: classrooms.map((classroom) => ({
          key: classroom.public_id,
          name: classroom.name,
          enabled: classroom.study_room_pilot,
          enabledByLevel: classroom.level_pilot,
        })),
      }
    }),
  )

  router.patch(`/api${PATH}`, team(), async (c) => {
    const { scope, key, enabled, school } = await readJson(c, PilotBody)
    const useCase = new UpdateStudyRoomPilot({ targets: new StudyRoomPilotRepository(), policy: new ManageStudyRoomPilotPolicy() })
    const result = await useCase.call({ actor: c.var.actor, scope, key, enabled: enabledOf(enabled) })
    if (!result.ok && result.code === "invalid") return c.json({ error: "invalid" }, 422)
    const back = school === undefined ? PATH : `${PATH}?${new URLSearchParams({ school })}`
    return sendResult(c, result, () => redirectTo(c, back, { notice: t("teams.study_room_pilots.update.saved") }))
  })
}

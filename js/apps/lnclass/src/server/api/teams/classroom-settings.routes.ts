import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { editClassroomSettings, updateClassroomSettings } from "./classroom-settings-actions.ts"

const PATH = "/api/teams/schools/:school_public_id/classroom-settings/:public_id"
const targetOf = (actor: Actor, params: { school_public_id: string; public_id: string }) => ({
  actor,
  schoolPublicId: params.school_public_id,
  classroomPublicId: params.public_id,
})

/** « Modifier la classe » de la fiche. */
export default (router: Router): void => {
  router.get(`${PATH}/edit`, team(), (c) => editClassroomSettings(c, targetOf(c.var.actor, c.req.param())))
  router.on(["PATCH", "PUT"], PATH, team(), (c) =>
    updateClassroomSettings(c, targetOf(c.var.actor, c.req.param()), (name) => t("teams.classroom_settings.update.saved", { name })),
  )
}

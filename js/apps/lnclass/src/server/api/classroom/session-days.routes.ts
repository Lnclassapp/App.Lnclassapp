import { SessionDaysInput } from "@lnclass/domain/classroom/dtos/session-days-input"
import { SetSessionDaysPolicy } from "@lnclass/domain/classroom/policies/set-session-days-policy"
import { SetSessionDays } from "@lnclass/domain/classroom/use-cases/set-session-days"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type EditSessionDaysModel, SessionDaysBody } from "#contracts/classroom/session-days.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, sendErrors, sendResult } from "#server/http/responses.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { SessionDaysRepository } from "#server/infrastructure/classroom/repositories/session-days-repository.ts"

const scope = "classroom.session_days"

/** Les jours où l'enseignant voit la classe ; les échéances déjà données ne bougent pas. */
export default (router: Router): void => {
  router.get("/api/classrooms/:classroom_public_id/session_days/edit", roles("teacher"), async (c) => {
    const { actor } = c.var
    const classroom = await new ClassroomRepository().findByPublicId({ publicId: c.req.param("classroom_public_id") })
    if (classroom === null || classroom.isArchived) return notFound(c)
    return sendResult(c, new SetSessionDaysPolicy().call({ actor, classroom }), async () => {
      const days = actor === null ? null : await new SessionDaysRepository().for({ teacherId: actor.userId, classroomId: classroom.id })
      return {
        classroomPublicId: classroom.publicId,
        classroomName: classroom.name,
        weekdays: [...(days?.weekdays ?? [])],
        today: toCalendarDate(systemClock.now()),
      } satisfies EditSessionDaysModel
    })
  })

  router.on(["PATCH", "PUT"], "/api/classrooms/:classroom_public_id/session_days", roles("teacher"), async (c) => {
    const { weekdays } = await readJson(c, SessionDaysBody)
    const dto = new SessionDaysInput({ classroomPublicId: c.req.param("classroom_public_id"), weekdays })
    const useCase = new SetSessionDays({
      classrooms: new ClassroomRepository(),
      sessionDays: new SessionDaysRepository(),
      policy: new SetSessionDaysPolicy(),
      clock: systemClock,
    })
    const result = await useCase.call({ actor: c.var.actor, dto })
    // La vue ne dit que deux raisons : aucun jour coché, ou un jour hors du lundi au vendredi.
    if (!result.ok && result.errors.weekdays) {
      const key = result.errors.weekdays.includes("blank") ? "blank" : "invalid"
      return sendErrors(c, { weekdays: [t(`${scope}.edit.${key}`)] })
    }
    return sendResult(c, result, () => ({ flash: { kind: "notice", message: t(`${scope}.update.saved`) } }), { form: true })
  })
}

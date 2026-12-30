import { AssignExerciseBatch } from "@lnclass/domain/classroom/use-cases/assign-exercise-batch"
import { AssignmentBatchBody, type SentBatchReply } from "#contracts/classroom/assignment-batches.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { type Flash, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { dueClosing } from "#web/lib/due-date.ts"
import { assigningDependencies, reasonOf, refuse } from "./assigning.ts"

/** Un devoir composé : les exercices choisis dans les feuilles, envoyés d'un coup à une classe. Un refus n'écrit rien. */
export default (router: Router): void => {
  router.post("/api/classrooms/:classroom_public_id/assignment_batches", roles("teacher"), async (c) => {
    const body = await readJson(c, AssignmentBatchBody)
    const result = await new AssignExerciseBatch({ ...assigningDependencies(), eventLog: new EventLogRepository() }).call({
      actor: c.var.actor,
      classroomPublicId: c.req.param("classroom_public_id"),
      exercisePublicIds: Array.isArray(body.exercise_public_ids) ? body.exercise_public_ids : null,
      weekdays: body.weekdays ?? null,
      expectedDueOn: body.expected_due_on ?? null,
    })
    if (!result.ok && (result.code === "invalid" || result.code === "conflict")) {
      if (result.errors.weekdays) return refuse(c, t("classroom.assignments.batch.needs_session_days"))
      const reason = reasonOf(result)
      return refuse(c, t(`classroom.assignments.${reason === "other_level" ? "refusals" : "batch"}.${reason}`))
    }

    return sendResult(c, result, ({ classroom, created, skipped }) => {
      const dueOn = created[0]?.dueOn ?? null
      const message =
        dueOn === null
          ? null
          : t("classroom.assignments.batch.done", { classroom: classroom.name, count: created.length, date: dueClosing(dueOn) })
      const titles = skipped.map(({ name }) => name).join(", ")
      const alreadyAssigned = skipped.length > 0 ? t("classroom.assignments.batch.already_assigned", { titles }) : null
      const reply: SentBatchReply = {
        classroomPublicId: classroom.publicId,
        classroomName: classroom.name,
        message,
        skipped: alreadyAssigned,
        created: created.map(({ publicId, assignable, dueOn: due }) => ({
          exercisePublicId: assignable.key,
          title: assignable.name ?? "",
          assignmentPublicId: publicId,
          dueOn: due,
        })),
      }
      const flash: Flash | null = message
        ? { kind: "notice", message }
        : alreadyAssigned
          ? { kind: "info", message: alreadyAssigned }
          : null
      return { ...reply, ...(flash && { flash }) }
    })
  })
}

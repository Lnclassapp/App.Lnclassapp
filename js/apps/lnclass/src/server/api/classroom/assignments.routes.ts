import { AssignmentInput } from "@lnclass/domain/classroom/dtos/assignment-input"
import type { Assignable } from "@lnclass/domain/classroom/entities/assignable"
import type { Assignment } from "@lnclass/domain/classroom/entities/assignment"
import type { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { AssignPolicy } from "@lnclass/domain/classroom/policies/assign-policy"
import { SetSessionDaysPolicy } from "@lnclass/domain/classroom/policies/set-session-days-policy"
import { ArchiveAssignment } from "@lnclass/domain/classroom/use-cases/archive-assignment"
import { AssignResource } from "@lnclass/domain/classroom/use-cases/assign-resource"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import {
  ArchiveParams,
  type AssignedReply,
  AssignmentBody,
  type NewAssignmentModel,
  NewAssignmentQuery,
} from "#contracts/classroom/assignments.ts"
import { l, t } from "#i18n/server.ts"
import { readJson, readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, sendErrors, sendResult } from "#server/http/responses.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { dueClosing } from "#web/lib/due-date.ts"
import { assigningDependencies, reasonOf, refuse } from "./assigning.ts"

const refusal = (reason: string): string => t(`classroom.assignments.refusals.${reason}`)

export default (router: Router): void => {
  // « Quels jours voyez-vous la <classe> ? » : l'étape des jours, réservée à l'enseignant de la classe active.
  router.get("/api/classrooms/:classroom_public_id/assignments/new", roles("teacher", "team"), async (c) => {
    const { actor } = c.var
    const { assignable_key: key } = readQuery(c, NewAssignmentQuery)
    const classroom = await new ClassroomRepository().findByPublicId({ publicId: c.req.param("classroom_public_id") })
    if (classroom === null || classroom.isArchived) return notFound(c)
    const assignable = new AssignPolicy().call({ actor, classroom })
    const allowed = assignable.ok ? new SetSessionDaysPolicy().call({ actor, classroom }) : assignable
    return sendResult(c, allowed, async () => {
      const exercise = await readableExercise(key)
      if (exercise === null) return notFound(c)
      return {
        classroomPublicId: classroom.publicId,
        classroomName: classroom.name,
        exercisePublicId: exercise.key,
        today: toCalendarDate(systemClock.now()),
      } satisfies NewAssignmentModel
    })
  })

  router.post("/api/classrooms/:classroom_public_id/assignments", roles("teacher", "team"), async (c) => {
    const { actor } = c.var
    const classroomPublicId = c.req.param("classroom_public_id")
    const body = await readJson(c, AssignmentBody)
    const dto = new AssignmentInput({
      classroomPublicId,
      assignableType: body.assignable_type ?? null,
      assignableKey: body.assignable_key ?? null,
      weekdays: body.weekdays ?? null,
    })
    const result = await new AssignResource(assigningDependencies()).call({ actor, dto })
    if (!result.ok && result.errors.weekdays) {
      const classroom = await new ClassroomRepository().findByPublicId({ publicId: classroomPublicId })
      if (classroom === null || (await readableExercise(dto.assignableKey)) === null) return notFound(c)
      return sendErrors(c, { weekdays: [t("classroom.assignments.new.weekdays_blank")] })
    }
    if (!result.ok && (result.code === "conflict" || result.code === "invalid")) return refuse(c, refusal(reasonOf(result)))
    // La carte de l'exercice (feuille de l'enseignant) : la notification porte « Annuler ».
    const isCard = body.card === "1" && actor?.isTeacher === true
    return sendResult(c, result, (assigned) => {
      const message = assignedMessage(assigned, isCard)
      if (!isCard) return { flash: { kind: "notice", message } }
      return {
        message,
        undo: {
          label: t("classroom.assignments.create.undo"),
          method: "patch",
          href: `/assignments/${assigned.assignment.publicId}/archive?batch_sheet=1&classroom_public_id=${assigned.classroom.publicId}`,
        },
      } satisfies AssignedReply
    })
  })

  // Le bouton envoie sa classe, ou « Annuler » la porte dans son adresse : l'assignation doit lui appartenir.
  router.patch("/api/assignments/:public_id/archive", roles("teacher", "team"), async (c) => {
    const body = await readJson(c, ArchiveParams)
    const archive = new ArchiveAssignment({
      classrooms: new ClassroomRepository(),
      assignments: new AssignmentRepository(),
      policy: new AssignPolicy(),
      clock: systemClock,
    })
    const result = await archive.call({
      actor: c.var.actor,
      classroomPublicId: body.classroom_public_id ?? readQuery(c, ArchiveParams).classroom_public_id ?? "",
      publicId: c.req.param("public_id"),
    })
    if (!result.ok && (result.code === "conflict" || result.code === "invalid")) return refuse(c, refusal(reasonOf(result)))
    return sendResult(c, result, (archived) => ({
      flash: { kind: "notice", message: t("classroom.assignments.archive.done", namesOf(archived)) },
    }))
  })
}

/** L'exercice publié, aux parents publiés (ADR-0035) ; null sinon. */
async function readableExercise(key: string): Promise<Assignable | null> {
  const resolved = await new AssignmentRepository().resolveAssignable({ type: "Exercise", key })
  return resolved?.isReadable ? resolved.assignable : null
}

type Outcome = { assignment: Assignment; classroom: Classroom }
const namesOf = ({ assignment, classroom }: Outcome) => ({ name: assignment.assignable.name, classroom: classroom.name })

function assignedMessage(outcome: Outcome, isCard: boolean): string {
  const { dueOn } = outcome.assignment
  if (dueOn === null) return t("classroom.assignments.create.done", namesOf(outcome))
  if (isCard) return t("classroom.assignments.create.card_done", { classroom: outcome.classroom.name, date: l(dueOn, "due_short") })
  return t("classroom.assignments.create.done_due", { ...namesOf(outcome), date: dueClosing(dueOn) })
}

import { databaseTransaction } from "@lnclass/db"
import { PublishExercise } from "@lnclass/domain/assessment/use-cases/publish-exercise"
import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import { type CascadeRoot, type CascadeSummary, PublishCascade } from "@lnclass/domain/catalog/use-cases/publish-cascade"
import { PublishCourse } from "@lnclass/domain/catalog/use-cases/publish-course"
import { PublishEssential } from "@lnclass/domain/catalog/use-cases/publish-essential"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { ErrorRecord } from "@lnclass/domain/shared/errors"
import { t } from "#i18n/server.ts"
import type { AppContext } from "#server/http/env.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { CourseRepository } from "#server/infrastructure/catalog/repositories/course-repository.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { refused } from "./taxonomy.ts"

/** Ce que reçoit chaque geste de l'équipe sur une leçon, une notion ou un exercice. */
export const contentDependencies = () => ({
  auditLog: new AuditLogRepository(),
  transaction: databaseTransaction,
  policy: new ManageContentPolicy(),
  clock: systemClock,
})

/** La raison d'un refus métier (conflict) : le use case en donne toujours une. */
export function reasonOf(errors: ErrorRecord): string {
  const [reason] = errors.base ?? []
  if (typeof reason !== "string") throw new Error("refus sans raison")
  return reason
}

/** « Tout publier », sur les vrais adaptateurs : l'écran de l'équipe et le chargement des leçons du dépôt. */
export const publishCascade = (): PublishCascade => {
  const dependencies = contentDependencies()
  const courses = new CourseRepository()
  const essentials = new EssentialRepository()
  const exercises = new ExerciseRepository()
  return new PublishCascade({
    courses,
    essentials,
    exercises,
    transaction: dependencies.transaction,
    policy: dependencies.policy,
    publishCourse: new PublishCourse({ courses, ...dependencies }),
    publishEssential: new PublishEssential({ essentials, ...dependencies }),
    publishExercise: new PublishExercise({ exercises, ...dependencies }),
  })
}

/** « Tout publier » d'une leçon ou d'une notion : le bilan, puis la page se relit. */
export async function publishAll(c: AppContext, root: CascadeRoot, slug: string): Promise<Response> {
  const result = await publishCascade().call({ actor: c.var.actor, root, slug })
  if (!result.ok && result.code === "conflict") return refused(c, t(`teams.essentials.transition.${reasonOf(result.errors)}`))
  return sendResult(c, result, (summary) => {
    if (summary.root === null) return notFound(c) // supprimée pendant la publication
    return c.json({ flash: { kind: "notice", message: doneMessage(root, summary.root.name, summary), also: warnings(summary) } })
  })
}

const doneMessage = (root: CascadeRoot, name: string | null, { essentials, exercises }: CascadeSummary): string =>
  t(`teams.publish_cascade.done.${root}`, {
    name,
    essentials: t("teams.publish_cascade.essentials", { count: essentials }),
    exercises: t("teams.publish_cascade.exercises", { count: exercises }),
  })

/** Ce qui reste en brouillon : les images d'abord, les questions incomplètes ensuite. */
const warnings = ({ skipped, skippedImages }: CascadeSummary) =>
  Object.entries({ skipped_images: skippedImages, skipped: skipped - skippedImages })
    .filter(([, count]) => count !== 0)
    .map(([key, count]) => ({ kind: "warning", message: t(`teams.publish_cascade.${key}`, { count }) }))

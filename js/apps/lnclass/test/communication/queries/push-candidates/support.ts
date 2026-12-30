import type { ClassroomAssignmentsTable, ExerciseSessionsTable, PushPreferencesTable } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { PushCandidate } from "@lnclass/domain/communication/entities/push-candidate"
import { PushMessage } from "@lnclass/domain/communication/entities/push-message"
import type { Insertable } from "kysely"
import { t } from "#i18n/server.ts"
import { assignment, attempt, done, exerciseWith, publishedEssential, session } from "../../../assessment/queries/support.ts"
import { DAY, HOUR, shift, student, update } from "../support.ts"

export { attempt, session }
export type Exercise = Awaited<ReturnType<typeof exerciseWith>>

export const NOW = new Date("2026-11-18T12:30:00Z")
export const ago = (milliseconds: number): Date => shift(NOW, -milliseconds)

export const subscribe = (userId: number) => create("push_subscriptions", { user_id: userId })
export const preference = (userId: number, attributes: Partial<Insertable<PushPreferencesTable>> = {}) =>
  create("push_preferences", { user_id: userId, ...attributes })

/** Un élève abonné, dans la classe donnée. */
export async function subscriber(classroomId: number | null = null) {
  const user = await student(classroomId)
  await subscribe(user.id)
  return user
}
/** Ceux qu'aucun motif ne vise : un élève non abonné, un qui a coupé, un compte anonymisé. */
export async function unreachable(classroomId: number | null = null) {
  const [silent, off, gone] = [await student(classroomId), await subscriber(classroomId), await subscriber(classroomId)]
  await preference(off.id, { turned_off_at: ago(DAY) })
  await update("users", gone.id, { anonymized_at: NOW })
  return [silent, off, gone]
}

/** Un cours publié de la matière, et ses exercices. */
export const courseIn = async (materialName: string, levelId?: number) =>
  create("courses", {
    status: "published",
    material_id: (await create("materials", { name: materialName })).id,
    ...(levelId && { level_id: levelId }),
  })
export const exerciseIn = async (courseId: number): Promise<Exercise> =>
  exerciseWith({ essential_id: (await publishedEssential({ course_id: courseId })).id })

/** « UN » → l'identifiant d'un envoi, sur 14 caractères. */
export const batchId = (name: string): string => name.padEnd(14, "0")

/** Un envoi de `size` exercices du cours à la classe. */
export async function sendSheet(
  size: number,
  { classroomId, courseId, ...attributes }: { classroomId: number; courseId: number } & Partial<Insertable<ClassroomAssignmentsTable>>,
) {
  const sent = []
  for (let index = 0; index < size; index++)
    sent.push(await assignment(classroomId, (await exerciseIn(courseId)).id, { assigned_at: ago(DAY), ...attributes }))
  return sent
}
export const handIn = (studentId: number, { id, assignable_id }: { id: number; assignable_id: number }) =>
  done(studentId, assignable_id, 100, { classroom_assignment_id: id })

/** Une session du cours, terminée à cette heure. */
export async function completed(
  studentId: number,
  courseId: number,
  at: Date,
  attributes: Partial<Insertable<ExerciseSessionsTable>> = {},
) {
  const exercise = await exerciseIn(courseId)
  return done(studentId, exercise.id, 100, { started_at: shift(at, -HOUR / 6), completed_at: at, ...attributes })
}

export const keys = (found: readonly PushCandidate[]): string[] => found.map((candidate) => candidate.objectKey).sort()
export const users = (found: readonly PushCandidate[]): number[] => found.map((candidate) => candidate.userId).sort((a, b) => a - b)
export const sole = (found: readonly PushCandidate[]): PushCandidate => {
  if (found.length !== 1 || !found[0]) throw new Error(`un candidat attendu, ${found.length} trouvés`)
  return found[0]
}
export const textOf = (candidate: PushCandidate): string => PushMessage.for(candidate, t).body

// Après le chargement des vraies leçons, archive les leçons fictives restées telles quelles. Rien n'est supprimé, tout se rouvre à l'écran.
// Les devoirs et les séances de salle à venir qui les visaient passent sur une vraie leçon du même niveau et de la même matière.
import { databaseTransaction, db, sql, transaction } from "@lnclass/db"
import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import { ArchiveCourse } from "@lnclass/domain/catalog/use-cases/archive-course"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { systemClock } from "@lnclass/domain/shared/clock"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { CourseRepository } from "#server/infrastructure/catalog/repositories/course-repository.ts"
import { StudyRoomLessonSourceQuery } from "#server/infrastructure/classroom/queries/study-room-lesson-source-query.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { type RealExercise, realExercises } from "./real-lessons.ts"
import { type Sample, untouchedSamples } from "./samples.ts"

export type Retired = { readonly archived: string[]; readonly redirected: number; readonly moved: number; readonly left: string[] }

type Assignment = { id: number; classroomId: number }
type Session = { id: number; courseId: number; levelId: number; materialId: number; seriesId: number | null; slug: string }

const journal = { courses: new CourseRepository(), auditLog: new AuditLogRepository(), policy: new ManageContentPolicy() }

/** Tout ou rien. left : les leçons fictives laissées en place, faute d'une vraie leçon à mettre à la place. */
export async function retireSamples(): Promise<Retired> {
  return transaction(async () => {
    const archived: string[] = []
    const left: string[] = []
    let redirected = 0
    for (const sample of await untouchedSamples()) {
      if (await reopened(sample)) continue
      const exercises = await realExercises(sample, sample.slug)
      const plan = exercises.length > 0 ? await redirections(sample, exercises) : null
      if (plan === null) {
        left.push(sample.slug)
        continue
      }
      for (const [assignment, exercise] of plan) await redirect(assignment, exercise)
      redirected += plan.size
      if (sample.status === "archived") continue
      await archive(sample)
      archived.push(sample.slug)
    }
    return { archived, redirected, moved: await moveSessions(), left }
  })
}

/** Déjà archivée une fois, puis republiée : quelqu'un l'a voulu, on n'y revient pas. */
async function reopened({ id, status }: Sample): Promise<boolean> {
  if (status === "archived") return false
  const past = db().selectFrom("audit_events").select("id").where("action", "=", "content.archived")
  return (await past.where("subject_type", "=", "Course").where("subject_id", "=", id).executeTakeFirst()) !== undefined
}

async function archive({ id, slug, status }: Sample): Promise<void> {
  const author = await db()
    .selectFrom("courses")
    .innerJoin("users", "users.id", "courses.author_id")
    .select(["users.id", "users.role", "users.team_role"])
    .where("courses.id", "=", id)
    .executeTakeFirstOrThrow()
  if (status === "published") {
    const actor = new Actor({ userId: author.id, role: author.role, teamRole: author.team_role })
    const done = await new ArchiveCourse({ ...journal, transaction: databaseTransaction, clock: systemClock }).call({ actor, slug })
    if (!done.ok) throw new Error(`leçon fictive ${slug} non archivée (${done.code})`)
    return
  }
  // L'écran n'archive pas un brouillon ; celui-ci ne doit pourtant pas rester parmi les vraies leçons de l'équipe.
  const at = systemClock.now()
  await journal.courses.transition({ id, to: "archived", at })
  const subject = { subjectType: "Course", subjectId: id, metadata: { slug, from: status } }
  await journal.auditLog.record({ action: "content.archived", actorId: author.id, ...subject, at })
}

/** Un exercice réel différent par devoir, jamais deux fois en cours dans une classe ; null s'il en manque. */
async function redirections({ id }: Sample, exercises: RealExercise[]): Promise<Map<Assignment, RealExercise> | null> {
  const { rows } = await sql<Assignment>`
    SELECT a.id::int AS id, a.classroom_id::int AS "classroomId" FROM classroom_assignments a JOIN exercises e ON e.id = a.assignable_id
    WHERE a.assignable_type = 'Exercise' AND a.status = 'active' AND e.course_id = ${id} ORDER BY a.id`.execute(db())
  const plan = new Map<Assignment, RealExercise>()
  const taken = new Set<string>()
  const active = await sql<{ classroomId: number; exerciseId: number }>`
    SELECT classroom_id::int AS "classroomId", assignable_id::int AS "exerciseId" FROM classroom_assignments
    WHERE assignable_type = 'Exercise' AND status = 'active'`.execute(db())
  for (const { classroomId, exerciseId } of active.rows) taken.add(`${classroomId}-${exerciseId}`)
  for (const assignment of rows) {
    const exercise = exercises.find((one) => !taken.has(`${assignment.classroomId}-${one.id}`))
    if (exercise === undefined) return null
    taken.add(`${assignment.classroomId}-${exercise.id}`)
    plan.set(assignment, exercise)
  }
  return plan
}

/** L'ancien devoir est archivé avec les copies déjà rendues ; le nouveau reprend sa classe, son auteur, ses dates et son envoi. */
async function redirect(assignment: Assignment, exercise: RealExercise): Promise<void> {
  const at = systemClock.now()
  const old = await db()
    .updateTable("classroom_assignments")
    .set({ status: "archived", archived_at: at, updated_at: at })
    .where("id", "=", assignment.id)
    .returning(["classroom_id", "assigned_by_id", "assigned_at", "due_on", "batch_public_id", "created_at"])
    .executeTakeFirstOrThrow()
  const target = { public_id: newPublicId(), assignable_type: "Exercise", assignable_id: exercise.id, status: "active" }
  await db()
    .insertInto("classroom_assignments")
    .values({ ...old, ...target, updated_at: at })
    .execute()
}

/** Les séances de salle à venir dont la leçon est archivée, ou dont un exercice a disparu avec la leçon remplacée. */
async function moveSessions(): Promise<number> {
  const { rows } = await sql<Session>`
    SELECT s.id::int AS id, c.id::int AS "courseId", c.slug, c.level_id::int AS "levelId", c.material_id::int AS "materialId",
           c.series_id::int AS "seriesId"
    FROM study_room_sessions s JOIN courses c ON c.id = s.course_id
    WHERE s.starts_at > ${systemClock.now()} AND s.closed_at IS NULL AND (
      (c.status = 'archived' AND c.id = ANY(${(await untouchedSamples()).map(({ id }) => id)}::bigint[]))
      OR EXISTS (SELECT 1 FROM unnest(s.exercise_public_ids) AS wanted WHERE NOT EXISTS (SELECT 1 FROM exercises e WHERE e.public_id = wanted)))
    ORDER BY s.id`.execute(db())
  let moved = 0
  for (const session of rows) {
    const source = await sessionSource(session)
    if (source === null) continue
    await db()
      .updateTable("study_room_sessions")
      .set({ ...source, updated_at: systemClock.now() })
      .where("id", "=", session.id)
      .execute()
    moved += 1
  }
  return moved
}

/** Une fiche d'une vraie leçon et ses exercices : la même leçon si elle est devenue vraie, sinon la plus proche. */
async function sessionSource(session: Session) {
  const exercises = (await realExercises(session, session.slug)).filter(({ fromNotion }) => fromNotion)
  const chosen = exercises.find(({ courseId }) => courseId === session.courseId) ?? exercises[0]
  if (chosen === undefined) return null
  const notion = await db()
    .selectFrom("exercises")
    .innerJoin("essentials", "essentials.id", "exercises.essential_id")
    .select("essentials.slug")
    .where("exercises.id", "=", chosen.id)
    .executeTakeFirstOrThrow()
  const classroom = { level_id: session.levelId, series_id: session.seriesId }
  const wanted = { classroom, courseSlug: chosen.courseSlug, sheetKey: `notion-${notion.slug}`, exercisePublicId: null, actor: null }
  const source = await new StudyRoomLessonSourceQuery().call(wanted)
  return source && { course_id: source.course.id, sheet_key: wanted.sheetKey, exercise_public_ids: source.exercisePublicIds }
}

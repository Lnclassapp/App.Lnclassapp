import { type CoursesTable, db, type StudyRoomParticipationsTable } from "@lnclass/db"
import { StudyRoomRetention } from "@lnclass/domain/classroom/entities/study-room-retention"
import type { Selectable } from "kysely"
import type { StudyRoomAccess } from "./study-room-access-query.ts"
import type { StudyRoomPostRow } from "./study-room-post-details-query.ts"
import type { StudyRoomSessionRow } from "./study-room-screens-query.ts"

export type StudyRoomParticipationRow = Selectable<StudyRoomParticipationsTable>
export type StudyRoomLessonCourse = Pick<Selectable<CoursesTable>, "slug" | "name">
type LessonClassroom = { level_id: number; series_id: number | null }

const SESSIONS_LIMIT = 50
const LIMITS = { announcement: 20, message: 60 } as const
const REPORTS_LIMIT = 50

/** Les lectures que les contrôleurs de Rails font eux-mêmes pour les séances et la Récré d'une salle. */
export class StudyRoomActivityQuery {
  session(access: StudyRoomAccess, publicId: string): Promise<StudyRoomSessionRow | undefined> {
    return access.sessions().selectAll().where("public_id", "=", publicId).executeTakeFirst()
  }

  /** Échues, mais pas encore closes par la tâche. */
  overdue(access: StudyRoomAccess, at: Date): Promise<StudyRoomSessionRow[]> {
    return access.sessions().selectAll().where("closed_at", "is", null).where("ends_at", "<=", at).orderBy("id").execute()
  }

  running(access: StudyRoomAccess, at: Date): Promise<StudyRoomSessionRow[]> {
    return access.sessions().selectAll().where("starts_at", "<=", at).where("ends_at", ">", at).orderBy("starts_at").execute()
  }

  /** Pendant une composition, les messages sont fermés. */
  async isComposing(access: StudyRoomAccess, at: Date): Promise<boolean> {
    return (await this.running(access, at)).length > 0
  }

  upcoming(access: StudyRoomAccess, at: Date): Promise<StudyRoomSessionRow[]> {
    return access.sessions().selectAll().where("starts_at", ">", at).orderBy("starts_at").limit(SESSIONS_LIMIT).execute()
  }

  /** Celles de l'année scolaire : au-delà, les copies ne sont plus gardées. */
  finished(access: StudyRoomAccess, at: Date): Promise<StudyRoomSessionRow[]> {
    return access
      .sessions()
      .selectAll()
      .where("ends_at", ">=", StudyRoomRetention.cutoff(at))
      .where("ends_at", "<=", at)
      .orderBy("ends_at", "desc")
      .limit(SESSIONS_LIMIT)
      .execute()
  }

  /** Les participations d'un élève, par séance. */
  async participations(studentId: number, sessions: readonly { id: number }[]): Promise<Map<number, StudyRoomParticipationRow>> {
    if (sessions.length === 0) return new Map()
    const ids = sessions.map(({ id }) => id)
    const rows = await db()
      .selectFrom("study_room_participations")
      .selectAll()
      .where("student_id", "=", studentId)
      .where("study_room_session_id", "in", ids)
      .execute()
    return new Map(rows.map((row) => [row.study_room_session_id, row]))
  }

  participants(sessionId: number) {
    return db()
      .selectFrom("study_room_participations as participation")
      .innerJoin("users", "users.id", "participation.student_id")
      .select(["users.public_id", "users.first_name", "users.last_name"])
      .where("participation.study_room_session_id", "=", sessionId)
      .where("participation.removed_at", "is", null)
      .orderBy("participation.id")
      .execute()
  }

  course(id: number) {
    return db().selectFrom("courses").select("name").where("id", "=", id).executeTakeFirst()
  }

  /** Les leçons publiées du niveau et de la série des classes ; materialSlugs : les matières d'un enseignant, null pour un élève. */
  async lessonCourses(classrooms: readonly LessonClassroom[], materialSlugs: readonly string[] | null): Promise<StudyRoomLessonCourse[]> {
    if (classrooms.length === 0 || materialSlugs?.length === 0) return []
    const series = classrooms.flatMap(({ series_id }) => series_id ?? [])
    let courses = db()
      .selectFrom("courses")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .select(["courses.slug", "courses.name"])
      .where("courses.status", "=", "published")
      .where(
        "courses.level_id",
        "in",
        classrooms.map(({ level_id }) => level_id),
      )
      .where((eb) => eb.or([eb("courses.series_id", "is", null), ...(series.length > 0 ? [eb("courses.series_id", "in", series)] : [])]))
      .orderBy("courses.name")
    if (materialSlugs) courses = courses.where("materials.slug", "in", [...materialSlugs])
    return courses.execute()
  }

  /** Un message ou une annonce de la salle, s'il n'a pas été retiré. */
  post(access: StudyRoomAccess, publicId: string): Promise<StudyRoomPostRow | undefined> {
    return access.posts().selectAll().where("hidden_at", "is", null).where("public_id", "=", publicId).executeTakeFirst()
  }

  /** Les plus récents d'abord. */
  posts(access: StudyRoomAccess, kind: keyof typeof LIMITS): Promise<StudyRoomPostRow[]> {
    return access
      .posts()
      .selectAll()
      .where("hidden_at", "is", null)
      .where("kind", "=", kind)
      .orderBy("id", "desc")
      .limit(LIMITS[kind])
      .execute()
  }

  async hasPostedSince(access: StudyRoomAccess, since: Date): Promise<boolean> {
    const [column, id] = access.guest
      ? (["author_invitation_id", access.guest.id] as const)
      : (["author_id", access.actor?.userId ?? null] as const)
    const recent = access.posts().select("id").where(column, "=", id).where("kind", "=", "message").where("created_at", ">", since)
    return (await recent.limit(1).executeTakeFirst()) !== undefined
  }

  /** Un élève suspendu par un professeur de la classe. */
  async isMuted({ isOfficial, isStudent, actor, room }: StudyRoomAccess, at: Date): Promise<boolean> {
    if (!isOfficial || !isStudent || !actor) return false
    const mute = await db()
      .selectFrom("study_room_mutes")
      .select("id")
      .where("classroom_id", "=", room.id)
      .where("student_id", "=", actor.userId)
      .where("expires_at", ">", at)
      .executeTakeFirst()
    return mute !== undefined
  }

  /** Les messages dont un signalement attend l'équipe. */
  reportedPosts(): Promise<StudyRoomPostRow[]> {
    const pending = db().selectFrom("study_room_reports").select("study_room_post_id").where("resolved_at", "is", null)
    return db().selectFrom("study_room_posts").selectAll().where("id", "in", pending).orderBy("id", "desc").limit(REPORTS_LIMIT).execute()
  }
}

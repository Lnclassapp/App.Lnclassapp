import { db } from "@lnclass/db"
import type { Reader } from "@lnclass/domain/communication/entities/reader"
import type { ReadableMessagesPort } from "@lnclass/domain/communication/ports/readable-messages-port"
import { present } from "@lnclass/domain/communication/use-cases/present"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"

const messages = () => db().selectFrom("messages")
/** Des lignes de messages, filtrées, rangées ou coupées, sans colonne choisie : la relation d'ActiveRecord. */
export type MessageScope = ReturnType<typeof messages>

/** Le dernier jour d'affichage : la date de fin en est le lendemain, à 00:00 (UDR-0071 §3.8). */
export const lastDayOf = (endsAt: Date): CalendarDate => toCalendarDate(new Date(endsAt.getTime() - 1000))

/** L'audience qui désigne chaque rôle. L'équipe n'est l'audience d'aucune annonce : elle lit tout au titre de son rôle, pas par cette règle. */
const ROLE_AUDIENCES = { student: "students", teacher: "teachers", school_admin: "school_admins", team: null } as const

const enrolments = (studentId: number) =>
  db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .where("classroom_students.student_id", "=", studentId)

/** L'école de la dernière inscription d'un élève sans classe active (départ, classe archivée, année nouvelle). */
async function lastEnrolledSchoolId(studentId: number): Promise<number | null> {
  const last = await enrolments(studentId)
    .orderBy("classroom_students.joined_at", "desc")
    .orderBy("classroom_students.id", "desc")
    .select("classrooms.school_id")
    .limit(1)
    .executeTakeFirst()
  return last?.school_id ?? null
}

/** LA règle de lecture des annonces, seule définition en SQL : la liste, le carrousel et les fichiers en partent. */
export class ReadableMessages implements ReadableMessagesPort {
  static readonly ROLE_AUDIENCES = ROLE_AUDIENCES
  static readonly messages = messages

  /**
   * ADR-0078 §4.3 : publiée, published_at <= now < ends_at, et une audience qui couvre le lecteur — par rôle (« all » ou son
   * rôle ; nationale ou de son établissement), ou par classes (élève dont la classe principale active est ciblée). Sans
   * établissement, le lecteur ne lit que les annonces nationales.
   */
  scope({ reader, now }: { reader: Reader; now: Date }): MessageScope {
    const audience = ROLE_AUDIENCES[reader.role]
    if (audience === null) return messages().where((eb) => eb.lit(false))

    const { schoolId } = reader
    const classroomId = reader.role === "student" ? reader.classroomId : null
    return messages()
      .where("messages.status", "=", "published")
      .where("messages.published_at", "<=", now)
      .where("messages.ends_at", ">", now)
      .where((eb) => {
        const national = eb("messages.school_id", "is", null)
        const byRole = eb.and([
          eb("messages.audience", "in", ["all", audience]),
          schoolId === null ? national : eb.or([national, eb("messages.school_id", "=", schoolId)]),
        ])
        if (classroomId === null) return byRole
        const targeted = eb.selectFrom("message_classrooms").where("classroom_id", "=", classroomId).select("message_id")
        return eb.or([byRole, eb.and([eb("messages.audience", "=", "classrooms"), eb("messages.id", "in", targeted)])])
      })
  }

  /**
   * L'élève : sa classe principale active (ADR-0040) et l'établissement de celle-ci. Sans classe active, repli sur l'école de sa
   * dernière inscription (audit B-035) : il lit les annonces de cette école, par rôle, mais plus celles d'une classe.
   */
  async readerFor({ actor }: { actor: Actor | null }): Promise<Reader> {
    const { userId, role, schoolId, isStudent } = present(actor)
    if (!isStudent) return { userId, role, schoolId, classroomId: null }

    const active = await enrolments(userId)
      .where("classroom_students.primary", "=", true)
      .where("classroom_students.left_at", "is", null)
      .where("classrooms.status", "=", "active")
      .select(["classrooms.id", "classrooms.school_id"])
      .limit(1)
      .executeTakeFirst()
    return active
      ? { userId, role, schoolId: active.school_id, classroomId: active.id }
      : { userId, role, schoolId: await lastEnrolledSchoolId(userId), classroomId: null }
  }

  async isReadable({ reader, publicId, now }: { reader: Reader; publicId: string; now: Date }): Promise<boolean> {
    const found = await this.scope({ reader, now }).where("messages.public_id", "=", publicId).select("messages.id").executeTakeFirst()
    return found !== undefined
  }
}

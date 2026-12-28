import { db } from "@lnclass/db"
import { PushCandidate } from "@lnclass/domain/communication/entities/push-candidate"
import type { PushCandidatesPort } from "@lnclass/domain/communication/ports/push-candidates-port"
import { Subscribers } from "./subscribers.ts"

type Reader = { schoolId: number | null; classroomId: number | null }
type Announced = { id: number; publicId: string; audience: string; schoolId: number | null; publishedAt: Date }

const WINDOW = 48 * 3_600_000

/** L'annonce de l'équipe, publiée dans les 48 h, encore en cours, pour les élèves (tous, élèves, ou classes ciblées). */
const announcements = (now: Date): Promise<Announced[]> =>
  db()
    .selectFrom("messages")
    .innerJoin("users", "users.id", "messages.author_id")
    .where("users.role", "=", "team")
    .where("messages.status", "=", "published")
    .where("messages.published_at", ">=", new Date(now.getTime() - WINDOW))
    .where("messages.published_at", "<=", now)
    .where("messages.ends_at", ">", now)
    .where("messages.audience", "in", ["all", "students", "classrooms"])
    .where("messages.push_requested", "=", true)
    .orderBy("messages.id")
    .select((eb) => [
      "messages.id",
      "messages.public_id as publicId",
      "messages.audience",
      "messages.school_id as schoolId",
      eb.ref("messages.published_at").$notNull().as("publishedAt"),
    ])
    .execute()

/** « annonce:classe » pour chaque classe ciblée. */
async function targetsOf(messages: readonly Announced[]): Promise<Set<string>> {
  const ids = messages.filter((message) => message.audience === "classrooms").map((message) => message.id)
  if (ids.length === 0) return new Set()
  const rows = await db().selectFrom("message_classrooms").where("message_id", "in", ids).select(["message_id", "classroom_id"]).execute()
  return new Set(rows.map((row) => `${row.message_id}:${row.classroom_id}`))
}

/** La classe principale active et son école ; sans classe active, l'école de la dernière inscription. */
async function readersOf(studentIds: readonly number[]): Promise<Map<number, Reader>> {
  const rows = await db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .where("classroom_students.student_id", "in", studentIds)
    .orderBy("classroom_students.student_id")
    .orderBy("classroom_students.joined_at", "desc")
    .orderBy("classroom_students.id", "desc")
    .select([
      "classroom_students.student_id",
      "classroom_students.primary",
      "classroom_students.left_at",
      "classrooms.status",
      "classrooms.id",
      "classrooms.school_id",
    ])
    .execute()
  const enrolled = Map.groupBy(rows, (row) => row.student_id)
  const readers = [...enrolled].map(([studentId, own]): [number, Reader] => {
    const active = own.find((row) => row.primary && row.left_at === null && row.status === "active")
    return [studentId, { schoolId: (active ?? own[0])?.school_id ?? null, classroomId: active?.id ?? null }]
  })
  const others = studentIds.filter((id) => !enrolled.has(id)).map((id): [number, Reader] => [id, { schoolId: null, classroomId: null }])
  return new Map([...readers, ...others])
}

/**
 * Motif announcement : annonce publiée par l'équipe avec « Prévenir les élèves » depuis moins de 48 h, ni retirée ni terminée, que
 * l'élève lit et n'a pas masquée. La règle de lecture est celle de ReadableMessages.scope, évaluée en mémoire pour tous les élèves à
 * la fois (test de parité) ; un nombre fixe de lectures.
 */
export class Announcement implements PushCandidatesPort {
  async for({ now, userIds = null }: { now: Date; userIds?: readonly number[] | null }): Promise<PushCandidate[]> {
    const messages = await announcements(now)
    if (messages.length === 0) return []
    const studentIds = await Subscribers.userIds(userIds)
    if (studentIds.length === 0) return []

    const readers = await readersOf(studentIds)
    const targets = await targetsOf(messages)
    const rows = await db()
      .selectFrom("message_dismissals")
      .where(
        "message_id",
        "in",
        messages.map((message) => message.id),
      )
      .where("user_id", "in", studentIds)
      .select(["message_id", "user_id"])
      .execute()
    const dismissed = new Set(rows.map((row) => `${row.message_id}:${row.user_id}`))
    // ADR-0078 §4.3 : « all » ou « students », nationale ou de l'école du lecteur ; « classrooms », sa classe principale active.
    const reads = (message: Announced, reader: Reader): boolean =>
      message.audience === "classrooms"
        ? targets.has(`${message.id}:${reader.classroomId}`)
        : message.schoolId === null || message.schoolId === reader.schoolId

    return messages.flatMap((message) =>
      [...readers].flatMap(([userId, reader]) => {
        if (dismissed.has(`${message.id}:${userId}`) || !reads(message, reader)) return []
        const validUntil = new Date(message.publishedAt.getTime() + WINDOW)
        const objectKey = `announcement:${message.publicId}`
        return [new PushCandidate({ userId, motive: "announcement", objectKey, url: "/announcements", validUntil })]
      }),
    )
  }
}

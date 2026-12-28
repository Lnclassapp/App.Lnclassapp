import type { ClassroomsTable, MessageIllustrationsTable, MessagesTable, SchoolStaffsTable, SchoolsTable, UsersTable } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { Message } from "@lnclass/domain/communication/entities/message"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { Insertable, Selectable } from "kysely"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { DAY, HOUR, shift, teamMember } from "../repositories/support.ts"

export { database, join, leave, MINUTE, queriesOf, student, update } from "../../assessment/queries/support.ts"
export { DAY, HOUR, pick, shift, teamMember } from "../repositories/support.ts"

export type User = Selectable<UsersTable>
export type School = Selectable<SchoolsTable>
export type Classroom = Selectable<ClassroomsTable>
export type MessageRow = Selectable<MessagesTable>
type Columns<T> = Partial<Insertable<T>>

/** L'heure d'un fuseau UTC+0, celui d'Abidjan. */
export const at = (month: number, day: number, hour = 0, minute = 0): Date => new Date(Date.UTC(2026, month - 1, day, hour, minute))

export const school = (attributes: Columns<SchoolsTable> = {}) => create("schools", attributes)

/** Une classe ; sans établissement donné, celui de la fabrique. */
export const classroom = (of: Pick<School, "id"> | null = null, attributes: Columns<ClassroomsTable> = {}) =>
  create("classrooms", { ...(of && { school_id: of.id }), ...attributes })

type TeacherInput = Columns<UsersTable> & {
  school?: Pick<School, "id">
  classrooms?: readonly Classroom[]
  materials?: readonly { id: number }[]
  attachedAt?: Date
}

/** Un enseignant de l'établissement, avec ses matières dans l'ordre donné et ses classes. */
export async function teacher({ school: of, classrooms = [], materials, attachedAt = new Date(), ...attributes }: TeacherInput = {}) {
  const schoolId = of?.id ?? classrooms[0]?.school_id ?? (await school()).id
  const user = await create("users", { role: "teacher", ...attributes })
  await create("teacher_profiles", { user_id: user.id, onboarding_completed_at: new Date() })
  await create("teacher_schools", { teacher_id: user.id, school_id: schoolId, primary: true, created_at: attachedAt })
  await teaches(user.id, schoolId, materials ?? [await create("materials")])
  for (const { id } of classrooms) await create("teacher_classrooms", { teacher_id: user.id, classroom_id: id })
  return user
}

/** Les matières d'un enseignant dans un établissement, dans l'ordre donné. */
export async function teaches(teacherId: number, schoolId: number, materials: readonly { id: number }[]): Promise<void> {
  for (const [index, { id }] of materials.entries())
    await create("teacher_school_materials", {
      teacher_id: teacherId,
      school_id: schoolId,
      material_id: id,
      created_at: shift(new Date(), index * 1000 - DAY),
    })
}

export async function schoolAdmin(
  of: Pick<School, "id">,
  { staff = {}, ...attributes }: Columns<UsersTable> & { staff?: Columns<SchoolStaffsTable> } = {},
) {
  const user = await create("users", { role: "school_admin", ...attributes })
  await create("school_staffs", { user_id: user.id, school_id: of.id, position: "deputy", joined_via: "invitation", ...staff })
  return user
}

/** Une annonce publiée il y a une heure pour les élèves, sauf avis contraire ; elle dure 30 jours. Une annonce de classes prend l'établissement de la première. */
export async function message(
  author: Pick<User, "id">,
  { classrooms = [], ...columns }: Columns<MessagesTable> & { classrooms?: readonly Classroom[] } = {},
): Promise<MessageRow> {
  const status = columns.status ?? "published"
  const publishedAt = columns.published_at === undefined ? shift(new Date(), -HOUR) : columns.published_at
  const row = await create("messages", {
    title: "Devoirs communs",
    audience: "students",
    published_at: publishedAt,
    ends_at: status === "draft" || publishedAt === null ? null : shift(new Date(publishedAt), Message.DURATION),
    ...(classrooms[0] && { school_id: classrooms[0].school_id }),
    ...(status === "withdrawn" && { withdrawn_by_id: columns.withdrawn_by_id ?? (await teamMember()).id, withdrawn_at: new Date() }),
    ...columns,
    author_id: author.id,
    status,
  })
  for (const { id } of classrooms) await create("message_classrooms", { message_id: row.id, classroom_id: id })
  return row
}

/** Le fichier d'une annonce : seule sa ligne compte pour les lectures. */
export async function file(messageId: number, name: "image" | "audio"): Promise<void> {
  const blob = await create("active_storage_blobs", { filename: name, content_type: name === "image" ? "image/png" : "audio/mpeg" })
  await create("active_storage_attachments", { record_type: "Orm::Message", record_id: messageId, name, blob_id: blob.id })
}

const RECTANGLE = { name: "rect", attributes: { x: "8", y: "8", width: "48", height: "48", rx: "6" }, children: [] }
export const illustration = (name: string, author: Pick<User, "id">, attributes: Columns<MessageIllustrationsTable> = {}) =>
  create("message_illustrations", {
    name,
    created_by_id: author.id,
    view_box: "0 0 64 64",
    shapes: JSON.stringify([RECTANGLE]),
    ...attributes,
  })

export const dismiss = (messageId: number, userId: number) =>
  create("message_dismissals", { message_id: messageId, user_id: userId, dismissed_at: new Date() })

export async function actorOf(user: Pick<User, "id">): Promise<Actor> {
  const actor = await new UserRepository().actorFor({ userId: user.id })
  if (!actor) throw new Error("compte sans acteur")
  return actor
}

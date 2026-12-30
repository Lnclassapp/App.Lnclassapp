import { type DB, db, sql, transaction } from "@lnclass/db"
import { Message } from "@lnclass/domain/communication/entities/message"
import type { MessageRepositoryPort } from "@lnclass/domain/communication/ports/message-repository-port"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import type { Selectable } from "kysely"

type Row = Selectable<DB["messages"]>

/** Annonces avec leurs classes ciblées (ADR-0078, ADR-0081). */
export class MessageRepository implements MessageRepositoryPort {
  async findByPublicId({ publicId }: { publicId: string }): Promise<Message | null> {
    const [message] = await withClassrooms(await db().selectFrom("messages").selectAll().where("public_id", "=", publicId).execute())
    return message ?? null
  }

  create({ message }: { message: Message }): Promise<Message> {
    return transaction(async () => {
      const now = new Date()
      const row = await db()
        .insertInto("messages")
        .values({
          ...written(message),
          author_id: message.authorId,
          public_id: message.publicId ?? newPublicId(),
          created_at: now,
          updated_at: now,
        })
        .returningAll()
        .executeTakeFirstOrThrow()
      return toEntity(row, await target(row.id, message.classroomIds))
    })
  }

  /** La ligne est verrouillée puis relue : une écriture lue avant un archivage ou un retrait ne la rend pas vivante. */
  update({ message }: { message: Message }): Promise<Message | null> {
    return transaction(async () => {
      const id = message.id ?? 0
      const stored = await db().selectFrom("messages").selectAll().where("id", "=", id).forUpdate().executeTakeFirstOrThrow()
      if (toEntity(stored, []).isFrozen) return null

      const values = written(message)
      const row = differs(stored, values)
        ? await db()
            .updateTable("messages")
            .set({ ...values, updated_at: new Date() })
            .where("id", "=", id)
            .returningAll()
            .executeTakeFirstOrThrow()
        : stored
      await db().deleteFrom("message_classrooms").where("message_id", "=", id).execute()
      return toEntity(row, await target(id, message.classroomIds))
    })
  }

  async clearDismissals({ messageId }: { messageId: number }): Promise<number> {
    const { numDeletedRows } = await db().deleteFrom("message_dismissals").where("message_id", "=", messageId).executeTakeFirstOrThrow()
    return Number(numDeletedRows)
  }

  async dueForPublication({ now }: { now: Date }): Promise<Message[]> {
    return withClassrooms(
      await db()
        .selectFrom("messages")
        .selectAll()
        .where("status", "=", "scheduled")
        .where("published_at", "<=", now)
        .orderBy("published_at")
        .orderBy("id")
        .execute(),
    )
  }

  async authorRole({ message }: { message: Message }): Promise<Actor["role"]> {
    const { role } = await db().selectFrom("users").select("role").where("id", "=", message.authorId).executeTakeFirstOrThrow()
    return role as Actor["role"]
  }

  /**
   * ADR-0081 §4.1 : le verrou de la ligne users dure jusqu'à la fin de la transaction de l'appelant ; une seconde parution
   * du même auteur attend ici, puis lit ce que la première a écrit. FOR NO KEY UPDATE, pas FOR UPDATE : une ligne qui
   * référence l'auteur (journal d'audit…, FOR KEY SHARE) s'écrit pendant tout le téléversement.
   */
  async liveOf({ authorId, now, schoolId = null }: { authorId: number; now: Date; schoolId?: number | null }): Promise<Message[]> {
    await db().selectFrom("users").select("id").where("id", "=", authorId).forNoKeyUpdate().execute()
    // published_at n'est pas comparé à now : une parution concurrente qui a lu son horloge avant le verrou doit compter
    // celle que l'autre vient de publier.
    return withClassrooms(
      await db()
        .selectFrom("messages")
        .selectAll()
        .where("author_id", "=", authorId)
        .where("status", "=", "published")
        .where("ends_at", ">", now)
        .$if(schoolId !== null, (query) => query.where("school_id", "=", schoolId))
        .orderBy("published_at")
        .orderBy("id")
        .execute(),
    )
  }

  /** Une seule écriture conditionnelle, qui verrouille la ligne : le reste est celui de la base, jamais une copie lue avant. */
  async publishScheduled({ id, now }: { id: number; now: Date }): Promise<Message | null> {
    const [message] = await withClassrooms(
      await db()
        .updateTable("messages")
        .set({ status: "published", updated_at: new Date() })
        .where("id", "=", id)
        .where("status", "=", "scheduled")
        .where("published_at", "<=", now)
        .returningAll()
        .execute(),
    )
    return message ?? null
  }
}

/** Ce qu'une écriture pose sur la ligne ; l'auteur et le public_id ne changent qu'à la création. */
const written = (message: Message) => ({
  title: message.title,
  body: message.body,
  audience: message.audience,
  school_id: message.schoolId,
  illustration: message.illustration,
  status: message.status,
  published_at: message.publishedAt,
  ends_at: message.endsAt,
  edited_at: message.editedAt,
  withdrawn_at: message.withdrawnAt,
  withdrawn_by_id: message.withdrawnById,
  theme: message.theme,
  illustration_id: message.illustrationId,
  push_requested: message.pushRequested,
})

/** Comme update! : sans changement, la ligne n'est pas réécrite et garde son updated_at. */
const differs = (stored: Row, values: ReturnType<typeof written>): boolean =>
  (Object.keys(values) as (keyof typeof values)[]).some((column) => plain(stored[column]) !== plain(values[column]))
const plain = (value: Row[keyof Row]) => (value instanceof Date ? value.getTime() : value)

/** Écrit les classes ciblées, une fois chacune. → leurs ids triés. */
async function target(messageId: number, classroomIds: readonly number[]): Promise<number[]> {
  const ids = [...new Set(classroomIds)].sort((a, b) => a - b)
  if (ids.length > 0)
    await db()
      .insertInto("message_classrooms")
      .values(ids.map((id) => ({ message_id: messageId, classroom_id: id })))
      .execute()
  return ids
}

/** Une requête pour toutes les classes, quel que soit le nombre d'annonces. */
async function withClassrooms(rows: Row[]): Promise<Message[]> {
  if (rows.length === 0) return []
  const targets = await db()
    .selectFrom("message_classrooms")
    .select(["message_id", sql<number[]>`array_agg(classroom_id ORDER BY classroom_id)`.as("ids")])
    .where(
      "message_id",
      "in",
      rows.map(({ id }) => id),
    )
    .groupBy("message_id")
    .execute()
  const idsOf = new Map(targets.map(({ message_id, ids }) => [message_id, ids]))
  return rows.map((row) => toEntity(row, idsOf.get(row.id) ?? []))
}

const toEntity = (row: Row, classroomIds: number[]): Message =>
  new Message({
    id: row.id,
    publicId: row.public_id,
    authorId: row.author_id,
    title: row.title,
    body: row.body,
    audience: row.audience as Message["audience"],
    schoolId: row.school_id,
    classroomIds,
    illustration: row.illustration as Message["illustration"],
    status: row.status as Message["status"],
    publishedAt: row.published_at,
    endsAt: row.ends_at,
    editedAt: row.edited_at,
    withdrawnAt: row.withdrawn_at,
    withdrawnById: row.withdrawn_by_id,
    theme: row.theme as Message["theme"],
    illustrationId: row.illustration_id,
    pushRequested: row.push_requested,
  })

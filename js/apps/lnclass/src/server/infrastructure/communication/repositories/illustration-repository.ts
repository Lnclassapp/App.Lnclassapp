import { type DB, db, jsonb, sql, transaction } from "@lnclass/db"
import { Illustration } from "@lnclass/domain/communication/entities/illustration"
import type { IllustrationRepositoryPort } from "@lnclass/domain/communication/ports/illustration-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import type { Selectable } from "kysely"

/** Bibliothèque d'illustrations de l'équipe (ADR-0081 §4.3) : jamais supprimées, seulement retirées. */
export class IllustrationRepository implements IllustrationRepositoryPort {
  async findByPublicId({ publicId }: { publicId: string }): Promise<Illustration | null> {
    return read(await db().selectFrom("message_illustrations").selectAll().where("public_id", "=", publicId).executeTakeFirst())
  }

  async available(): Promise<Illustration[]> {
    const rows = await db()
      .selectFrom("message_illustrations")
      .selectAll()
      .where("retired_at", "is", null)
      .orderBy("created_at")
      .orderBy("id")
      .execute()
    return rows.map(toEntity)
  }

  async findAllByIds({ ids }: { ids: readonly number[] }): Promise<Map<number, Illustration>> {
    if (ids.length === 0) return new Map()
    const rows = await db().selectFrom("message_illustrations").selectAll().where("id", "in", ids).execute()
    return new Map(rows.map((row) => [row.id, toEntity(row)]))
  }

  async create({ illustration }: { illustration: Illustration }): Promise<Illustration> {
    const { createdById } = illustration
    if (createdById === null) throw new Error("illustration sans auteur")
    const now = new Date()
    return transaction(async () =>
      toEntity(
        await db()
          .insertInto("message_illustrations")
          .values({
            public_id: illustration.publicId ?? newPublicId(),
            name: illustration.name,
            view_box: illustration.viewBox,
            shapes: jsonb<unknown>(illustration.shapes),
            created_by_id: createdById,
            retired_at: illustration.retiredAt,
            created_at: now,
            updated_at: now,
          })
          .returningAll()
          .executeTakeFirstOrThrow(),
      ),
    )
  }

  async rename({ id, name }: { id: number; name: string }): Promise<Illustration | null> {
    return read(
      await db()
        .updateTable("message_illustrations")
        .set({ name, updated_at: new Date() })
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirst(),
    )
  }

  /** Seule une illustration encore offerte prend la date : un second retrait ne la déplace pas. */
  async retire({ id, at }: { id: number; at: Date }): Promise<Illustration | null> {
    await db()
      .updateTable("message_illustrations")
      .set({ retired_at: at, updated_at: new Date() })
      .where("id", "=", id)
      .where("retired_at", "is", null)
      .execute()
    return read(await db().selectFrom("message_illustrations").selectAll().where("id", "=", id).executeTakeFirst())
  }

  /**
   * Verrou consultatif de transaction : aucune ligne n'est verrouillée, les lectures passent, et il tombe avec la
   * transaction de l'appelant. Une seule bibliothèque, une seule clé (la même qu'en Rails).
   */
  async lockLibrary(): Promise<true> {
    await sql`SELECT pg_advisory_xact_lock(hashtext('message_illustrations'))`.execute(db())
    return true
  }
}

type Row = Selectable<DB["message_illustrations"]>

const read = (row: Row | undefined): Illustration | null => (row ? toEntity(row) : null)

const toEntity = (row: Row): Illustration =>
  new Illustration({
    id: row.id,
    publicId: row.public_id,
    name: row.name,
    viewBox: row.view_box,
    shapes: row.shapes as Illustration["shapes"],
    createdById: row.created_by_id,
    retiredAt: row.retired_at,
  })

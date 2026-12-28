import { db } from "@lnclass/db"
import { Illustration, type Shape } from "@lnclass/domain/communication/entities/illustration"
import { Message } from "@lnclass/domain/communication/entities/message"

/** addedAt : la date d'ajout (« Ajoutée le 5 oct. »). */
export type IllustrationLibraryQueryRow = { illustration: Illustration; addedAt: Date }

/** La bibliothèque d'illustrations d'annonce lue par l'équipe (ADR-0081 §4.3). */
export class IllustrationLibraryQuery {
  /** Retirées comprises, par date d'ajout : l'ordre du choix des auteurs. */
  async call(): Promise<IllustrationLibraryQueryRow[]> {
    const rows = await db().selectFrom("message_illustrations").selectAll().orderBy("created_at").orderBy("id").execute()
    return rows.map((row) => ({
      illustration: new Illustration({
        id: row.id,
        publicId: row.public_id,
        name: row.name,
        viewBox: row.view_box,
        // Écrites par IllustrationRepository, après la liste blanche des formes.
        shapes: row.shapes as readonly Shape[],
        createdById: row.created_by_id,
        retiredAt: row.retired_at,
      }),
      addedAt: row.created_at,
    }))
  }

  /** La tuile du Référentiel : les 8 de base et les illustrations de l'équipe encore proposées. */
  async count(): Promise<number> {
    const { count } = await db()
      .selectFrom("message_illustrations")
      .where("retired_at", "is", null)
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .executeTakeFirstOrThrow()
    return Message.ILLUSTRATIONS.length + count
  }
}

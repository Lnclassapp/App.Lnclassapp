import { type DB, db, refusingBrokenReference } from "@lnclass/db"
import type { Interaction } from "@lnclass/domain/crm/entities/interaction"
import type { InteractionRepositoryPort } from "@lnclass/domain/crm/ports/interaction-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"

/** Journal des échanges d'une école, en ajout seul (CA-12) : ni modification, ni suppression. */
export class InteractionRepository implements InteractionRepositoryPort {
  /** Du plus récent au plus ancien ; l'identifiant départage deux échanges de même instant. */
  async recentForSchool({ schoolId, limit, offset }: { schoolId: number; limit: number; offset: number }): Promise<Interaction[]> {
    const rows = await db()
      .selectFrom("crm_interactions")
      .selectAll()
      .where("school_id", "=", schoolId)
      .orderBy("occurred_at", "desc")
      .orderBy("id", "desc")
      .limit(limit)
      .offset(offset)
      .execute()
    return rows.map(toEntity)
  }

  /** Un identifiant public inconnu (ou d'une autre école) est refusé : jamais un lien nul en silence. */
  async create({
    interaction,
    contactPublicId = null,
  }: {
    interaction: Interaction
    contactPublicId?: string | null
  }): Promise<Result<Interaction>> {
    let contactId = interaction.contactId
    if (contactPublicId !== null) {
      const contact = await db()
        .selectFrom("crm_contacts")
        .select("id")
        .where("school_id", "=", interaction.schoolId)
        .where("public_id", "=", contactPublicId)
        .executeTakeFirst()
      if (!contact) return failure("not_found")
      contactId = contact.id
    }

    const now = new Date()
    // L'établissement vient d'être supprimé : introuvable.
    return refusingBrokenReference(failure("not_found"), async () => {
      const row = await db()
        .insertInto("crm_interactions")
        .values({
          public_id: newPublicId(),
          school_id: interaction.schoolId,
          author_id: interaction.authorId,
          kind: interaction.kind,
          occurred_at: interaction.occurredAt,
          contact_id: contactId,
          contact_name: interaction.contactName,
          outcome: interaction.outcome,
          next_step: interaction.nextStep,
          note: interaction.note,
          source: interaction.source,
          created_at: now,
          updated_at: now,
        })
        .returningAll()
        .executeTakeFirstOrThrow()
      return success(toEntity(row))
    })
  }
}

const toEntity = (row: Selectable<DB["crm_interactions"]>): Interaction => ({
  publicId: row.public_id,
  schoolId: row.school_id,
  authorId: row.author_id,
  kind: row.kind as Interaction["kind"],
  occurredAt: row.occurred_at,
  contactId: row.contact_id,
  contactName: row.contact_name,
  outcome: row.outcome as Interaction["outcome"],
  nextStep: row.next_step,
  note: row.note,
  source: row.source as Interaction["source"],
})

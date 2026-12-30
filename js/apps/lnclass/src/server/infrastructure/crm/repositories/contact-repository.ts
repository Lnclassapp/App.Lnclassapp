import { type DB, db, refusingBrokenReference, sql } from "@lnclass/db"
import { Contact } from "@lnclass/domain/crm/entities/contact"
import type { ContactRepositoryPort } from "@lnclass/domain/crm/ports/contact-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"

/** Contacts d'une école ; retirer un contact, c'est l'archiver. */
export class ContactRepository implements ContactRepositoryPort {
  async activeForSchool({ schoolId }: { schoolId: number }): Promise<Contact[]> {
    const rows = await db()
      .selectFrom("crm_contacts")
      .selectAll()
      .where("archived_at", "is", null)
      .where("school_id", "=", schoolId)
      .orderBy(sql`lower(full_name)`)
      .orderBy("id")
      .execute()
    return rows.map(toEntity)
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<Contact | null> {
    const row = await find(publicId)
    return row ? toEntity(row) : null
  }

  /** Un numéro mal formé est refusé ici avant l'écriture (la base le refuse aussi : crm_contacts_phone_format). */
  async create({ contact }: { contact: Contact }): Promise<Result<Contact>> {
    if (contact.phone !== null && !Contact.PHONE_FORMAT.test(contact.phone)) return failure("invalid", { phone: ["invalid"] })

    const now = new Date()
    // L'établissement vient d'être supprimé : introuvable.
    return refusingBrokenReference(failure("not_found"), async () => {
      const row = await db()
        .insertInto("crm_contacts")
        .values({
          public_id: newPublicId(),
          school_id: contact.schoolId,
          full_name: contact.fullName,
          position: contact.position,
          phone: contact.phone,
          note: contact.note,
          created_by_id: contact.createdById,
          created_at: now,
          updated_at: now,
        })
        .returningAll()
        .executeTakeFirstOrThrow()
      return success(toEntity(row))
    })
  }

  async archive({ publicId, at }: { publicId: string; at: Date }): Promise<Result<Contact>> {
    const row = await find(publicId)
    if (!row) return failure("not_found")
    if (row.archived_at !== null) return success(toEntity(row))

    await db().updateTable("crm_contacts").set({ archived_at: at, updated_at: new Date() }).where("id", "=", row.id).execute()
    return success(toEntity({ ...row, archived_at: at }))
  }
}

type Row = Selectable<DB["crm_contacts"]>

const find = (publicId: string): Promise<Row | undefined> =>
  db().selectFrom("crm_contacts").selectAll().where("public_id", "=", publicId).executeTakeFirst()

const toEntity = (row: Row): Contact =>
  new Contact({
    publicId: row.public_id,
    schoolId: row.school_id,
    fullName: row.full_name,
    position: row.position as Contact["position"],
    phone: row.phone,
    note: row.note,
    createdById: row.created_by_id,
    archivedAt: row.archived_at,
  })

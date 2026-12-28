import type { Result } from "../../shared/result.ts"
import type { Contact } from "../entities/contact.ts"

/** Contacts d'une école ; retrait = archivage, jamais de suppression. */
export interface ContactRepositoryPort {
  /** Non archivés, par nom. */
  activeForSchool(input: { schoolId: number }): Promise<Contact[]>
  findByPublicId(input: { publicId: string }): Promise<Contact | null>
  /** → invalid { phone: ["invalid"] } */
  create(input: { contact: Contact }): Promise<Result<Contact>>
  /** Archiver un contact déjà archivé est sans effet. → not_found */
  archive(input: { publicId: string; at: Date }): Promise<Result<Contact>>
}

import type { ContactPosition } from "@lnclass/domain/crm/entities/contact"
import { z } from "zod"

export type ContactRow = { publicId: string; fullName: string; position: ContactPosition; phone: string | null; note: string | null }
/** GET /teams/schools/:school_public_id/contacts : sans les contacts retirés. */
export type ContactsModel = { schoolPublicId: string; contacts: ContactRow[] }
/** GET /teams/schools/:school_public_id/contacts/new */
export type NewContactModel = { schoolPublicId: string }
/** GET /teams/schools/:school_public_id/contacts/:public_id/archive */
export type ArchiveContactModel = { schoolPublicId: string; publicId: string; fullName: string }

const text = z.string().nullable().default(null).catch(null)
export const ContactBody = z.object({ full_name: text, position: text, phone: text, note: text })

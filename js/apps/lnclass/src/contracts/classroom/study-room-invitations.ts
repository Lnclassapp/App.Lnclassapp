import { z } from "zod"

/** « Rejoindre une salle privée » ; `code` null : à saisir. Le nom de la salle ne se montre pas avant d'entrer. */
export type InvitationPreviewModel = { code: string | null; guest: boolean }
export type GuestStudyRoomModel = { publicId: string; name: string; guestName: string }

/** Une valeur d'une autre forme vaut absente, comme `permit`. */
export const InvitationCode = z.object({ code: z.string().default("").catch("") })

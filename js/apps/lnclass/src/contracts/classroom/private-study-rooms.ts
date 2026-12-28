import { z } from "zod"

export type PrivateRoomMember = {
  name: string
  admin: boolean
  /** Seulement pour qui gère la salle : la clé des gestes sur ce membre. */
  publicId: string | null
}
export type PrivateRoomInvitation = {
  publicId: string
  /** null : une invitation élève. */
  guestName: string | null
  expiresAt: string
}
export type PrivateStudyRoomModel = {
  publicId: string
  name: string
  ownerName: string
  members: PrivateRoomMember[]
  canManage: boolean
  isOwner: boolean
  /** Vide pour un simple membre. */
  invitations: PrivateRoomInvitation[]
}

/** Montrée une seule fois : ni le lien ni le code ne se relisent. */
export type IssuedInvitationModel = {
  link: string
  /** Le code à recopier ; null pour un enseignant, qui n'a que le lien. */
  code: string | null
  expiresAt: string
}

export const PrivateRoomBody = z.object({ name: z.string().default("") })
export const IssueInvitationBody = z.object({ role: z.string().nullable().default(null), guest_name: z.string().default("") })
export const RoomMemberBody = z.object({ operation: z.string().nullable().default(null) })

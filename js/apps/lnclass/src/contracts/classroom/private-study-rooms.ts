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

/** Une valeur d'une autre forme vaut absente, comme `permit`. */
const text = z.string().default("").catch("")
const choice = z.string().nullable().default(null).catch(null)
export const PrivateRoomBody = z.object({ name: text })
export const IssueInvitationBody = z.object({ role: choice, guest_name: text })
export const RoomMemberBody = z.object({ operation: choice })

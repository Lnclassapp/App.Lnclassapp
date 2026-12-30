import { z } from "zod"
import type { StudyRoomHeader } from "./study-rooms.ts"

/** Un message cité, ou la séance dont on parle. */
export type StudyRoomQuotedPost = { publicId: string; author: string | null }
export type StudyRoomQuotedSession = { publicId: string; title: string }

export type StudyRoomPostModel = {
  publicId: string
  author: string | null
  body: string
  at: string
  own: boolean
  /** Le message auquel il répond, sauf s'il a été retiré ; sinon la séance dont il parle. */
  replyTo: StudyRoomQuotedPost | null
  session: StudyRoomQuotedSession | null
  /** Un professeur de la classe peut suspendre cet auteur. */
  canMute: boolean
}

export type StudyRoomPostsModel = {
  room: StudyRoomHeader
  /** Les plus récentes d'abord. */
  announcements: StudyRoomPostModel[]
  /** Du plus ancien au plus récent. */
  messages: StudyRoomPostModel[]
  /** Une composition est en cours : lecture seule. */
  closed: boolean
  muted: boolean
  canAnnounce: boolean
  /** Le champ d'envoi s'ouvre sur une annonce. */
  announcing: boolean
  canReport: boolean
  canModerate: boolean
  replyTo: StudyRoomQuotedPost | null
  subject: StudyRoomQuotedSession | null
}

/** Une valeur d'une autre forme vaut absente, comme `permit`. */
const text = z.string().default("").catch("")
export const StudyRoomPostsQueryInput = z.object({ reply_to: text, subject: text, mode: text })
export const StudyRoomPostBody = z.object({ post_kind: text, body: text, reply_to: text, subject: text })

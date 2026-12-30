import type { Shape } from "@lnclass/domain/communication/entities/illustration"
import { z } from "zod"

/** Un dessin de l'équipe : ses formes sont revérifiées au rendu (ADR-0081 §4.3). */
export type AnnouncementDrawing = { viewBox: string; shapes: readonly Shape[] }

/**
 * Une carte d'annonce (carrousel, « Reçues », modération). illustration : une clé de base ou un dessin de l'équipe ;
 * lastName : null si l'écran ne le montre pas (auteur anonymisé, équipe, bande de l'élève et de l'enseignant) ; materials : « SVT », « PC, SVT », null sans matière.
 */
export type AnnouncementCard = {
  publicId: string
  title: string
  body: string
  illustration: string | AnnouncementDrawing
  theme: string
  authorRole: string
  gender: string | null
  lastName: string | null
  materials: string | null
  official: boolean
  image: boolean
  audio: boolean
  dismissed: boolean
}
/** anyReadable : au moins une annonce lisible, masquées comprises. Sans elle, les accueils n'affichent pas la section. */
export type AnnouncementCarousel = { cards: AnnouncementCard[]; anyReadable: boolean }

/** GET /announcements ; teacherAnnouncements : l'enseignant écrit des annonces (pilote), il a donc des onglets. */
export type InboxModel = { cards: AnnouncementCard[]; page: number; pages: number; teacherAnnouncements: boolean }
export const InboxQueryParams = z.object({ page: z.string().optional() })

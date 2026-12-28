import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"
import type { AnnouncementCard } from "./inboxes.ts"

/** schoolName : null pour une annonce nationale ; at : la date de publication, faite ou programmée (ISO) ; lastDay : dernier jour d'affichage. */
export type ModerationRow = { card: AnnouncementCard; schoolName: string | null; status: string; at: string; lastDay: CalendarDate }
/** GET /announcements/moderation ; q : la recherche de l'équipe, "" pour la direction. */
export type ModerationModel = { rows: ModerationRow[]; q: string; page: number; pages: number }
export const ModerationQueryParams = z.object({ q: z.string().optional(), page: z.string().optional() })

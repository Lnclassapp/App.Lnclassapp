import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"
import { sentText } from "../teams/some-field.ts"
import type { AnnouncementDrawing } from "./inboxes.ts"

/**
 * Une annonce de « Mes annonces ». status : celui de l'annonce, ou « ended ». illustration : null quand l'image de l'annonce la
 * remplace ; at (ISO) : la date de son statut, null pour un brouillon ; lastDay : dernier jour d'affichage d'une publiée.
 */
export type AuthoredMessage = {
  publicId: string
  title: string
  illustration: string | AnnouncementDrawing | null
  status: string
  audience: string
  schoolName: string | null
  classroomNames: string[]
  at: string | null
  lastDay: CalendarDate | null
  theme: string
  pushRequested: boolean
  manageable: boolean
}
/** GET /announcements/mine */
export type AuthoredMessagesModel = { rows: AuthoredMessage[]; page: number; pages: number }

/** Les valeurs de départ du formulaire, par nom de champ. */
export type AnnouncementValues = {
  title: string
  body: string
  scope: string | null
  school_public_id: string | null
  audience: string | null
  classroom_public_ids: readonly string[]
  theme: string
  illustration: string | null
  published_at: string | null
  push_requested: boolean
}
/** Un dessin de l'équipe que le formulaire propose ; sa valeur est son public_id. */
export type OfferedDrawing = AnnouncementDrawing & { publicId: string; name: string }
/** Ce que montre le formulaire. departing : les titres des annonces qu'une parution archiverait, la plus ancienne d'abord. */
export type AnnouncementFormModel = {
  values: AnnouncementValues
  schoolName: string | null
  /** Les classes d'un enseignant, [nom, public_id]. */
  classrooms: readonly (readonly [string, string])[]
  drawings: OfferedDrawing[]
  departing: string[]
}
/** GET /announcements/new ; ?school= : l'équipe venue de la fiche d'un établissement. */
export type NewAnnouncementModel = AnnouncementFormModel
export const NewAnnouncementParams = z.object({ school: z.string().optional() })
export const AuthoredMessagesParams = z.object({ page: z.string().optional() })

/** L'annonce modifiée ; image, audio : elle a déjà ce fichier. */
export type EditedAnnouncement = { publicId: string; published: boolean; image: boolean; audio: boolean }
/** GET /announcements/:public_id/edit */
export type EditAnnouncementModel = AnnouncementFormModel & { announcement: EditedAnnouncement }

const Flag = z.union([z.string(), z.boolean()]).optional().catch(undefined)
/** POST /announcements, PATCH /announcements/:public_id ; les fichiers « image » et « audio » arrivent en multipart. */
export const AnnouncementBody = z.object({
  title: sentText,
  body: sentText,
  scope: sentText,
  school_public_id: sentText,
  audience: sentText,
  theme: sentText,
  illustration: sentText,
  remove_image: Flag,
  remove_audio: Flag,
  published_at: sentText,
  classroom_public_ids: z.array(z.string()).optional().catch(undefined),
  push_requested: Flag,
  commit: sentText,
})

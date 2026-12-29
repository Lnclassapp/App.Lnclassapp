import { z } from "zod"
import type { AnnouncementDrawing } from "../communication/inboxes.ts"
import { sentText } from "./some-field.ts"

/** addedAt : ISO. */
export type TeamIllustration = AnnouncementDrawing & { publicId: string; name: string; addedAt: string; retired: boolean }
/** GET /teams/announcement-illustrations : celles de l'équipe, retirées comprises, par date d'ajout. */
export type AnnouncementIllustrationsModel = { illustrations: TeamIllustration[] }
/** GET /teams/announcement-illustrations/:public_id/edit */
export type EditAnnouncementIllustrationModel = AnnouncementDrawing & { publicId: string; name: string }

/** POST (avec le fichier « file », en multipart) et PATCH. */
export const IllustrationBody = z.object({ name: sentText })

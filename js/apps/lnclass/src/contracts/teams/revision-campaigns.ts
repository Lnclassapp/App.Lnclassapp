import { z } from "zod"
import { sentText, someField } from "./some-field.ts"

export type RevisionCampaignStatus = "draft" | "active" | "closed"
type Shown = {
  publicId: string
  shortPath: string
  status: RevisionCampaignStatus
  /** null : la notion a été supprimée. */
  notionName: string | null
  courseName: string | null
  levelName: string | null
}
/** host : l'hôte de l'adresse courte, « lnclass.com ». */
export type RevisionCampaignsModel = { host: string; campaigns: Shown[] }
export type NewRevisionCampaignModel = {
  host: string
  /** L'adresse prise si le champ reste vide. */
  nextShortPath: string
  notionGroups: { label: string; options: [name: string, slug: string][] }[]
}
export type EditRevisionCampaignModel = Shown & {
  host: string
  /** L'adresse complète à copier. */
  url: string
  /** Faux dès la première publication. */
  isPathEditable: boolean
  destinationUrl: string | null
}

export const RevisionCampaignBody = someField(z.object({ notion: sentText, short_path: sentText, whatsapp_url: sentText }))
/** Rails lit la valeur brute (.to_s) : une autre forme n'est pas vide, elle est invalide. */
export const RevisionCampaignPathBody = z.object({ short_path: z.string().optional().catch("[]") })

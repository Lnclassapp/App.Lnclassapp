import type { RevisionCampaignStatus } from "#contracts/teams/revision-campaigns.ts"
import type { BadgeTone } from "#web/components/badge.tsx"

export const STATUS_TONES: Record<RevisionCampaignStatus, BadgeTone> = { draft: "neutral", active: "success", closed: "warning" }

/** L'adresse courte telle qu'on la lit : « lnclass.com/r1 ». */
export const shortAddress = (host: string, shortPath: string): string => `${host}/${shortPath}`

export const joined = (...names: (string | null)[]): string => names.filter((name) => name !== null).join(" · ")

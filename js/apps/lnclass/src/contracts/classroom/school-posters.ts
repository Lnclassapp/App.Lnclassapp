import type { PosterCard } from "./posters.ts"

/** GET /schools/:school_public_id/posters et /school-admin/posters. */
export type SchoolPostersModel = { schoolName: string; backHref: string; posters: PosterCard[] }

import { failure, type Result, success } from "./result.ts"

export const CONTENT_STATUSES = ["draft", "published", "archived"] as const
export type ContentStatus = (typeof CONTENT_STATUSES)[number]

const TRANSITIONS: Record<ContentStatus, readonly ContentStatus[]> = {
  draft: ["published"],
  published: ["archived"],
  archived: ["published"],
}

/** Cycle de vie des cours, fiches et exercices ; le retour au brouillon est interdit (ADR-0035). */
export function transitionContentStatus(input: {
  from: ContentStatus
  to: ContentStatus
  parentPublished: boolean
}): Result<ContentStatus> {
  if (!TRANSITIONS[input.from].includes(input.to)) return failure("conflict", { base: ["transition_not_allowed"] })
  if (input.to === "published" && !input.parentPublished) return failure("conflict", { base: ["parent_not_published"] })
  return success(input.to)
}

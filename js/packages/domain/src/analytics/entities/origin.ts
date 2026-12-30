import { Source } from "./source.ts"

/** Premier contact d'un visiteur ; sans cookie lisible, « direct ». */
export type Origin = {
  readonly source: Source
  readonly campaign: string | null
  readonly visitorId: string | null
  readonly seenAt: Date | null
}

/** Ce que le cookie d'origine a laissé, sans garantie. */
export type OriginFields = { source?: string | null; campaign?: string | null; visitorId?: string | null; seenAt?: Date | null }

export const Origin = {
  /** La source rendue est toujours dans Source.ALL. */
  resolve(raw: OriginFields | null): Origin {
    return {
      source: Source.ALL.find((source) => source === raw?.source) ?? Source.DIRECT,
      campaign: raw?.campaign ?? null,
      visitorId: raw?.visitorId ?? null,
      seenAt: raw?.seenAt ?? null,
    }
  },
}

const WRITABLE = ["standard", "colleague", "direction", "team"] as const
/** « code » est historique : lu, jamais réécrit (ADR-0083 §4.2). */
const ALL = [...WRITABLE, "code"] as const

export type WritableArrivalChannel = (typeof WRITABLE)[number]
export type ArrivalChannelName = (typeof ALL)[number]

export const ArrivalChannel = { ALL, WRITABLE }

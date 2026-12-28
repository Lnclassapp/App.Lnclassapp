import { type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"
import { RubyRandom } from "./ruby-random.ts"
import type { UserUsage } from "./user-usage.ts"

export type CallReason = "heavy" | "new" | "dropped"
export type CallListEntry = { readonly usage: UserUsage; readonly reason: CallReason }
export type CallCandidates = Readonly<Partial<Record<CallReason, readonly UserUsage[]>>>

const SIZE = 10
const QUOTAS = { heavy: 4, new: 3, dropped: 3 } as const
const REASONS = Object.keys(QUOTAS) as readonly CallReason[]

/** Le jour julien (Date#jd) : la graine de Rails. */
const julianDay = (date: CalendarDate): number => daysBetween("1970-01-01", date) + 2_440_588

function take(picked: CallListEntry[], pool: readonly UserUsage[], reason: CallReason, count: number): void {
  let left = count
  for (const usage of pool) {
    if (left <= 0) return
    if (picked.some((entry) => entry.usage.publicId === usage.publicId)) continue
    picked.push({ usage, reason })
    left -= 1
  }
}

/** Les « 10 personnes à appeler cette semaine » : stable toute la semaine (la graine est le lundi). */
export const CallList = {
  SIZE,
  QUOTAS,

  /** Dix au plus, une personne au plus une fois ; une raison qui manque de candidats est complétée par les autres, dans l'ordre des quotas. */
  draw({ candidates, weekMonday }: { candidates: CallCandidates; weekMonday: CalendarDate }): CallListEntry[] {
    const random = new RubyRandom(julianDay(weekMonday))
    const pools = REASONS.map((reason) => ({ reason, pool: random.shuffle(candidates[reason] ?? []) }))
    const picked: CallListEntry[] = []
    for (const { reason, pool } of pools) take(picked, pool, reason, QUOTAS[reason])
    for (const { reason, pool } of pools) take(picked, pool, reason, SIZE - picked.length)
    return random.shuffle(picked)
  },
}

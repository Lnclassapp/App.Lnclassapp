import { WeeklyStreak } from "@lnclass/domain/classroom/entities/weekly-streak"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { ROLE_INK } from "#web/lib/navigation.ts"
import type { Tone } from "./class-link.tsx"

const t = scope(studentHomes, "classroom.student_homes.week")
const FILLS = {
  band: { on: "bg-on-brand", off: "bg-on-brand/30", text: ROLE_INK.text },
  column: { on: "bg-brand", off: "bg-brand/20", text: "text-mute" },
} as const

/** La série de la semaine : cinq segments et une phrase, jamais de classement ; absente à zéro jour. */
export function Week({ days: count, id, tone }: { days: number; id: string; tone: Tone }) {
  const streak = new WeeklyStreak({ days: count })
  if (!streak.isVisible) return null
  const { on, off, text } = FILLS[tone]
  return (
    <div
      id={id}
      role="img"
      className="flex items-center gap-2"
      aria-label={count > WeeklyStreak.GOAL ? t(".label_beyond", { count }) : t(".label", { count })}
    >
      <div className="flex w-20 shrink-0 gap-1.5" aria-hidden="true">
        {Array.from({ length: WeeklyStreak.GOAL }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: cinq segments fixes
          <i key={index} className={cx("h-2 flex-1 rounded-full", index < streak.filled ? on : off)} />
        ))}
      </div>
      <p className={cx("truncate text-sm", text)}>{t(".text", { count })}</p>
    </div>
  )
}

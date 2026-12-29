import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { createElement as h } from "react"
import type { MedalCountsModel } from "#contracts/school-admin/classrooms.ts"
import { badgeLabel } from "../assessment/badges-helper.ts"
import { BADGE_ICON_CLASSES, ComprehensionTrophy } from "../assessment/comprehension-helper.ts"

/** « 8 Bronze  6 Argent  3 Or », en trophées colorés ; « Pas encore » sans médaille, jamais une moyenne. */
export function MedalCounts({ counts }: { counts: MedalCountsModel }) {
  const won = Grading.BADGE_ORDER.flatMap((level) => {
    const count = counts[level] ?? 0
    return count > 0 ? [{ level, count }] : []
  })
  if (won.length === 0) return h("span", { className: "text-mute" }, badgeLabel(null))
  return h(
    "span",
    { className: "inline-flex flex-wrap items-center gap-x-3 gap-y-1" },
    won.map(({ level, count }) =>
      h(
        "span",
        { key: level, className: "inline-flex items-center gap-1 whitespace-nowrap" },
        h(ComprehensionTrophy, { className: BADGE_ICON_CLASSES[level] }),
        h("span", null, `${count} ${badgeLabel(level)}`),
      ),
    ),
  )
}

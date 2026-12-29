import { type BadgeLevel, Grading } from "@lnclass/domain/assessment/entities/grading"
import { createElement as h } from "react"
import { medals } from "#i18n/generated/_medals.ts"
import messages from "#i18n/generated/assessment/badges.ts"
import layouts from "#i18n/generated/shared/layouts.ts"
import { scope } from "#i18n/index.ts"
import type { BadgeTone } from "#web/components/badge.tsx"
import { BADGE_ICON_CLASSES, ComprehensionTrophy } from "./comprehension-helper.ts"

const t = scope(messages, "assessment.badges")
const tBadge = scope(medals, "badge")

/** La pastille qui porte un trophée est neutre. */
const BADGE_PILL = "ui-badge ui-badge-md border border-line bg-mist text-ink"
const TONES: Readonly<Record<BadgeLevel, BadgeTone>> = { bronze: "warning", silver: "neutral", gold: "gold", diamond: "info" }
const REWARD = "inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-0.5 font-display text-sm font-medium text-ink"
const REWARD_TINTS: Readonly<Record<BadgeLevel, string>> = {
  bronze: "bg-gold/10",
  silver: "bg-mist ring-1 ring-line",
  gold: "bg-gold/25",
  diamond: "bg-info-soft",
}

export const badgeLabel = (level: BadgeLevel | null): string => t(`.levels.${level ?? "none"}`)
export const badgeTone = (level: BadgeLevel | null): BadgeTone => (level ? TONES[level] : "neutral")
/** L'aide des médailles, en mots. */
export const badgesTip = (): string => scope(layouts, "shared.info_tips")(".badges")
/** « 14/20 », d'une note déjà arrondie par Grading. */
export const gradeText = (grade: number): string => t(".grade", { grade })
export const gradeLabel = (score: number): string => gradeText(Grading.gradeOn20(score))
/** « 14/20 », ou « À refaire » pour une copie sans note. */
export const gradeOrRedo = (grade: number | null): string => (grade === null ? t(".redo") : gradeText(grade))
/** La médaille au-dessus ; null au Diamant et sans médaille. */
export const nextMedal = (level: BadgeLevel | null): BadgeLevel | null =>
  level && (Grading.BADGE_ORDER[Grading.BADGE_ORDER.indexOf(level) + 1] ?? null)

/** « Or » à l'œil, « Médaille Or » à l'oreille. */
const names = (level: BadgeLevel) => [
  h("span", { key: "name", "aria-hidden": true }, badgeLabel(level)),
  h("span", { key: "label", className: "sr-only" }, tBadge(".label", { level: badgeLabel(level) })),
]

/** La médaille lue par la query, jamais recalculée d'un score ; null, une copie sans médaille gagnée : « À refaire ». */
export const MedalTag = ({ level, size = "size-5" }: { level: BadgeLevel | null; size?: string }) =>
  level
    ? h(
        "span",
        { className: "inline-flex items-center gap-1 font-display font-medium text-ink" },
        h(ComprehensionTrophy, { className: BADGE_ICON_CLASSES[level], size }),
        names(level),
      )
    : h("span", { className: "text-mute" }, t(".redo"))

/** La médaille en récompense, pastille à sa couleur, trophée sur un rond blanc. */
const MedalReward = ({ level }: { level: BadgeLevel | null }) =>
  level
    ? h(
        "span",
        { className: `${REWARD} ${REWARD_TINTS[level]}` },
        h(
          "span",
          { className: "grid size-6 place-items-center rounded-full bg-white", "aria-hidden": true },
          h(ComprehensionTrophy, { className: BADGE_ICON_CLASSES[level] }),
        ),
        names(level),
      )
    : h("span", { className: "text-sm text-mute" }, t(".redo"))

/** La note sur 20 au-dessus de la médaille ; une copie sans médaille n'a pas de note : « À refaire » seul, jamais « 0/20 ». */
export const GradeAndMedal = ({ score, level }: { score: number | null; level: BadgeLevel | null }) =>
  h(GradeWithMedal, { grade: score === null ? null : Grading.gradeOn20(score), level })

/** La même chose, d'une note déjà sur 20. */
export const GradeWithMedal = ({ grade, level }: { grade: number | null; level: BadgeLevel | null }) =>
  h(
    "span",
    { className: "flex flex-col items-end gap-1" },
    grade !== null &&
      level &&
      h("span", { className: "text-base font-medium text-ink tabular-nums", "data-grade": true }, gradeText(grade)),
    h(MedalReward, { level }),
  )

/** « Or 3 » ; rien à zéro. */
export const BadgePill = ({ level, count }: { level: BadgeLevel; count: number }) =>
  count === 0
    ? null
    : h(
        "span",
        { className: BADGE_PILL },
        h(ComprehensionTrophy, { className: BADGE_ICON_CLASSES[level] }),
        " ",
        badgeLabel(level),
        " ",
        count,
      )

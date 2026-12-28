import type { ReactNode } from "react"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { dueBadge } from "#web/lib/due-date.ts"
import type { Role } from "#web/lib/shell.ts"
import { Icon, type IconName } from "./icon.tsx"

const t = scope(navigation, "shared.roles")

const TONES = {
  neutral: { chip: "bg-mist text-mute", dot: "bg-mute" },
  brand: { chip: "bg-brand-soft text-brand-strong", dot: "bg-brand" },
  info: { chip: "bg-info-soft text-info", dot: "bg-info" },
  success: { chip: "bg-success-soft text-success", dot: "bg-success" },
  warning: { chip: "bg-warning-soft text-warning", dot: "bg-warning-dot" },
  error: { chip: "bg-error-soft text-error", dot: "bg-error" },
  teacher: { chip: "bg-teacher/15 text-ink", dot: "bg-teacher" },
  school: { chip: "bg-school/10 text-school", dot: "bg-school" },
  team: { chip: "bg-team/10 text-team", dot: "bg-team" },
  gold: { chip: "bg-gold/20 text-ink", dot: "bg-gold" },
} as const
const ROLE_TONES = { student: "brand", teacher: "teacher", team: "team", school_admin: "school" } as const
const CATEGORIES: Record<string, { tone: BadgeTone; icon: IconName }> = {
  literature: { tone: "gold", icon: "book-open" },
  science: { tone: "brand", icon: "beaker" },
  other: { tone: "team", icon: "academic-cap" },
}

export type BadgeTone = keyof typeof TONES
export type BadgeSize = "sm" | "md"
type BadgeProps = { children: ReactNode; tone?: BadgeTone; size?: BadgeSize; icon?: IconName | undefined; dot?: boolean }

/** `ui_badge`. */
export const Badge = ({ children, tone = "neutral", size = "md", icon, dot = false }: BadgeProps) => (
  <span className={cx("ui-badge", TONES[tone].chip, size === "sm" ? "ui-badge-sm" : "ui-badge-md")}>
    {dot && <span className={`size-1.5 rounded-full ${TONES[tone].dot}`} aria-hidden="true" />}
    {icon && <Icon name={icon} variant="mini" size="sm" />}
    {children}
  </span>
)

/** `ui_role_badge`. */
export const RoleBadge = ({ role, size = "md" }: { role: Role; size?: BadgeSize }) => (
  <Badge tone={ROLE_TONES[role]} size={size} dot>
    {t(`.${role}`)}
  </Badge>
)

type SubjectTag = { name: string; category: string | null }
/** `ui_subject_badge`. */
export function SubjectBadge({ name, category, size = "md" }: SubjectTag & { size?: BadgeSize }) {
  const { tone, icon } = (category !== null && CATEGORIES[category]) || { tone: "neutral" as const, icon: "book-open" as const }
  return (
    <Badge tone={tone} size={size} icon={icon}>
      {name}
    </Badge>
  )
}

/** `ui_subject_badges`. */
export const SubjectBadges = ({ tags, size = "md", gap = "gap-1.5" }: { tags: readonly SubjectTag[]; size?: BadgeSize; gap?: string }) => (
  <div className={`flex flex-wrap ${gap}`}>
    {tags.map((tag) => (
      <SubjectBadge key={tag.name} {...tag} size={size} />
    ))}
  </div>
)

/** `due_badge` : « Demain », « En retard… » ; rien sans échéance ou travail rendu. `on` : aujourd'hui, « AAAA-MM-JJ ». */
export function DueBadge({
  dueOn,
  on,
  done = false,
  size = "sm",
}: {
  dueOn: string | null
  on?: string
  done?: boolean
  size?: BadgeSize
}) {
  const badge = dueBadge(dueOn, { done, ...(on && { on }) })
  return (
    badge && (
      <Badge tone={badge.tone} size={size} icon={badge.icon}>
        {badge.label}
      </Badge>
    )
  )
}

import type { StudentHome } from "#contracts/classroom/student-homes.ts"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"
import { ROLE_INK } from "#web/lib/navigation.ts"

const t = scope(studentHomes, "classroom.student_homes.class_link")

/** band : blanc sur le bleu ; column : en tête de colonne, dès lg. */
export type Tone = "band" | "column"
type Props = { home: Pick<StudentHome, "classroomName" | "schoolLabel">; id: string; tone: Tone }

/** « 6ème B · LMH › », la porte de « Ma classe » ; un pseudo-élément invisible étend la zone tactile à 48 px. */
export const ClassLink = ({ home: { classroomName: classroom, schoolLabel: school }, id, tone }: Props) => (
  <A
    href="/students/classroom"
    id={id}
    aria-label={t(".aria", { classroom })}
    className={cx(
      "relative inline-flex min-h-6 max-w-full items-center gap-1 rounded-sm text-sm font-medium before:absolute before:inset-x-0 before:-inset-y-3 focus-visible:outline-2",
      tone === "band" ? [ROLE_INK.text, ROLE_INK.outline].join(" ") : "text-brand-strong focus-visible:outline-brand",
    )}
  >
    <span className="truncate">{t(".label", { classroom, school })}</span>
    <Icon name="chevron-right" variant="mini" size="sm" className="shrink-0" />
  </A>
)

import type { StudentHome } from "#contracts/classroom/student-homes.ts"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { avatarInitials } from "#web/components/avatar.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"
import { accountPanelPath, ROLE_FILL, ROLE_INK } from "#web/lib/navigation.ts"
import { HELP_PATH } from "#web/lib/paths.ts"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { ClassLink } from "./class-link.tsx"
import { Week } from "./week.tsx"

const t = scope(navigation, "shared.navigation.home_band")

/** Le bandeau bleu : l'avatar, la classe et la série, l'aide. */
export function Band({ home }: { home: StudentHome | null }) {
  const { name, avatarUrl } = useShellUser()
  return (
    <header
      className={cx("student-band", ROLE_FILL, ROLE_INK.text, "flex min-h-wave-band items-start justify-between gap-3 px-gutter pt-4")}
    >
      <A
        href={accountPanelPath("student")}
        aria-label={t(".account", { name })}
        className={`grid size-12 shrink-0 place-items-center rounded-full focus-visible:outline-2 ${ROLE_INK.outline} lg:hidden`}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" loading="lazy" decoding="async" className="size-12 rounded-full object-cover" />
        ) : (
          <span aria-hidden="true" className="grid size-12 place-items-center rounded-full bg-white text-sm font-medium text-brand-strong">
            {avatarInitials(name)}
          </span>
        )}
      </A>
      <div className="flex min-h-12 min-w-0 flex-1 flex-col justify-center gap-1">
        {home && (
          <>
            <ClassLink home={home} id="student_band_class" tone="band" />
            <Week days={home.daysWorked} id="student_week" tone="band" />
          </>
        )}
      </div>
      <A
        href={HELP_PATH}
        aria-label={t(".help")}
        className={`inline-flex min-h-tap size-12 shrink-0 items-center justify-center gap-2 rounded-full bg-on-brand/20 text-sm font-medium focus-visible:outline-2 ${ROLE_INK.text} ${ROLE_INK.outline} lg:hidden`}
      >
        <Icon name="headset" />
      </A>
    </header>
  )
}

import { A } from "#web/components/a.tsx"
import { cx } from "#web/lib/cx.ts"

const PILL = "inline-flex min-h-tap items-center rounded-full border px-4 text-sm font-medium"
const ACTIVE = "border-brand bg-brand text-on-brand"
const IDLE = "border-line bg-white text-ink hover:border-brand"
const FOCUS = "focus-visible:outline-2 focus-visible:outline-brand"

type PillProps = { label: string; href?: string; active?: boolean; ariaLabel?: string | undefined }

/** Une pastille de niveau ou de série ; sans adresse, la page affichée. */
export const Pill = ({ label, href, active = false, ariaLabel }: PillProps) => (
  <li>
    {href === undefined ? (
      <span aria-current="page" className={cx(PILL, ACTIVE)}>
        {label}
      </span>
    ) : (
      <A href={href} aria-current={active ? "page" : undefined} aria-label={ariaLabel} className={cx(PILL, FOCUS, active ? ACTIVE : IDLE)}>
        {label}
      </A>
    )}
  </li>
)

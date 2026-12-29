import screens from "#i18n/generated/shared/screens.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import type { Reveal } from "#web/lib/reveal.ts"

const t = scope(screens, "shared.screens")
const BUTTON =
  "flex min-h-tap w-full items-center justify-center px-4 text-base font-medium text-brand-strong hover:bg-mist " +
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"

/** « Voir plus (n) » au bas d'une carte blanche, et son annonce. */
export const MoreButton = ({ reveal, bordered = false }: { reveal: Reveal<never> | Reveal; bordered?: boolean }) => (
  <>
    {reveal.left > 0 && (
      <button type="button" onClick={reveal.more} className={cx(BUTTON, bordered && "border-t border-line")}>
        {t(".more", { count: reveal.left })}
      </button>
    )}
    <p className="sr-only" role="status" aria-live="polite">
      {reveal.message}
    </p>
  </>
)

import theme from "#i18n/generated/shared/theme_switch.ts"
import { scope } from "#i18n/index.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { useDarkMode } from "#web/lib/theme.ts"
import { Card } from "./card.tsx"
import { Icon } from "./icon.tsx"

const t = scope(theme, "shared.theme_switch")

/** La glissière d'un interrupteur ; le bouton qui l'entoure porte `group` et `aria-checked`. */
export const SwitchTrack = ({ className = "" }: { className?: string }) => (
  <span
    className={`relative ${className} h-7 w-12 shrink-0 rounded-full bg-mute transition group-aria-checked:bg-brand`}
    aria-hidden="true"
  >
    <span className="absolute top-1 left-1 size-5 rounded-full bg-white shadow-card transition group-aria-checked:translate-x-5" />
  </span>
)

/** `shared/theme_switch` : une icône dans l'en-tête, ou la carte « Apparence ». Caché tant que le JavaScript n'est pas là. */
export function ThemeSwitch({ variant = "card", wrapper }: { variant?: "icon" | "card"; wrapper?: string }) {
  const { dark, toggle } = useDarkMode()
  const hydrated = useHydrated()
  return (
    <div hidden={!hydrated} className={wrapper}>
      {variant === "icon" ? (
        <button
          type="button"
          role="switch"
          aria-checked={dark}
          aria-label={t(".label")}
          onClick={toggle}
          className="group grid size-tap cursor-pointer place-items-center rounded-full text-ink transition hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-brand"
        >
          <Icon name="moon" className="group-aria-checked:hidden" />
          <Icon name="sun" className="hidden group-aria-checked:block" />
        </button>
      ) : (
        <Card id="profile_theme" aria-labelledby="profile_theme_title">
          <h2 id="profile_theme_title" className="font-display text-lg leading-tight font-medium">
            {t(".title")}
          </h2>
          <button
            type="button"
            role="switch"
            aria-checked={dark}
            onClick={toggle}
            className="group mt-3 flex min-h-tap w-full cursor-pointer items-center justify-between gap-4 rounded-ln text-left focus-visible:outline-2 focus-visible:outline-brand"
          >
            <span>
              <span className="block font-medium">{t(".label")}</span>
              <span className="block text-sm text-mute">{t(".hint")}</span>
            </span>
            <SwitchTrack />
          </button>
        </Card>
      )}
    </div>
  )
}

import correct from "@icons/20/solid/check-circle.svg?raw"
import warning from "@icons/20/solid/exclamation-triangle.svg?raw"
import explanation from "@icons/20/solid/light-bulb.svg?raw"
import wrong from "@icons/20/solid/x-circle.svg?raw"
import download from "@icons/24/outline/arrow-down-tray.svg?raw"
import arrowLeft from "@icons/24/outline/arrow-left.svg?raw"
import arrowRight from "@icons/24/outline/arrow-right.svg?raw"
import signOut from "@icons/24/outline/arrow-right-start-on-rectangle.svg?raw"
import share from "@icons/24/outline/arrow-up-on-square.svg?raw"
import backspace from "@icons/24/outline/backspace.svg?raw"
import chart from "@icons/24/outline/chart-bar.svg?raw"
import chevronDown from "@icons/24/outline/chevron-down.svg?raw"
import chevronUp from "@icons/24/outline/chevron-up.svg?raw"
import copies from "@icons/24/outline/clipboard-document-check.svg?raw"
import clock from "@icons/24/outline/clock.svg?raw"
import pencil from "@icons/24/outline/pencil.svg?raw"
import plus from "@icons/24/outline/plus-circle.svg?raw"
import offline from "@icons/24/outline/signal-slash.svg?raw"

const ICONS = {
  arrowLeft,
  arrowRight,
  backspace,
  chart,
  chevronDown,
  chevronUp,
  clock,
  copies,
  correct,
  download,
  explanation,
  offline,
  pencil,
  plus,
  share,
  signOut,
  warning,
  wrong,
}
export type IconName = keyof typeof ICONS

/** Décorative : le texte ou l'aria-label d'à côté dit la même chose. */
export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 [&>svg]:size-full ${className}`}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: dessins du dépôt (vendor/heroicons), jamais une saisie
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  )
}

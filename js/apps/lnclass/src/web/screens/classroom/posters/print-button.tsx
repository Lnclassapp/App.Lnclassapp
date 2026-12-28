import type { ReactNode } from "react"
import { Icon } from "#web/components/icon.tsx"

/** Le contrôleur `print`, au style des pages d'affiches. */
export const PosterPrintButton = ({ children }: { children: ReactNode }) => (
  <button
    type="button"
    onClick={() => window.print()}
    className="inline-flex min-h-tap items-center gap-2 rounded-ln bg-brand px-5 font-medium text-on-brand"
  >
    <Icon name="printer" size="sm" />
    {children}
  </button>
)

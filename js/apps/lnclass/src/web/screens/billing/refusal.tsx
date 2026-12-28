import type { ReactNode } from "react"
import { Icon } from "#web/components/icon.tsx"

/** Le bandeau rouge d'un refus qui ne tient à aucun champ. */
export const Refusal = ({ children }: { children: ReactNode }) => (
  <div role="alert" className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
    <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5" />
    <p>{children}</p>
  </div>
)

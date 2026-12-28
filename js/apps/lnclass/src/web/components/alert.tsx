import type { ReactNode } from "react"
import { toSentence } from "#i18n/index.ts"
import { useForm } from "#web/lib/forms.ts"
import { Icon } from "./icon.tsx"

/** L'encadré rouge des erreurs `base`, en tête d'un formulaire ; rien sans erreur. */
export function Alert({ id, messages, children }: { id?: string; messages?: readonly string[] | undefined; children?: ReactNode }) {
  const { errors } = useForm()
  const lines = messages ?? errors["base"] ?? []
  if (!children && lines.length === 0) return null
  return (
    <div id={id} role="alert" className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
      <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
      {children ?? <p>{toSentence(lines)}</p>}
    </div>
  )
}

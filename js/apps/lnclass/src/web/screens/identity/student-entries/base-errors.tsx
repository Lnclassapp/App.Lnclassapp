import { toSentence } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"

/** L'alerte générale de l'entrée (trop de tentatives, verrouillage, autre app) ; une erreur de champ reste sous son champ. */
export const BaseErrors = ({ errors, id = "student-entry-alert" }: { errors: readonly string[] | undefined; id?: string }) =>
  errors &&
  errors.length > 0 && (
    <div id={id} role="alert" className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
      <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
      <p>{toSentence(errors)}</p>
    </div>
  )

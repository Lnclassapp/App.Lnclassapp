import { toSentence } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import type { Errors } from "#web/lib/api.ts"

/** Le lien de classe qui ne marche plus, puis la raison d'un refus (classe complète, retiré, débit…), qui prend le focus. */
export const PickerAlerts = ({ linkInvalid, errors, refusalId }: { linkInvalid: string | false; errors: Errors; refusalId: string }) => (
  <>
    {linkInvalid !== false && (
      <div
        id="classroom-link-invalid"
        role="alert"
        className="flex items-start gap-2 rounded-ln bg-warning-soft px-4 py-3 text-sm font-medium text-ink"
      >
        <Icon name="exclamation-triangle" variant="mini" size="sm" className="mt-0.5 shrink-0 text-warning" />
        <p>{linkInvalid}</p>
      </div>
    )}
    {errors["base"] && errors["base"].length > 0 && (
      <div
        id={refusalId}
        role="alert"
        tabIndex={-1}
        data-autofocus=""
        className="flex scroll-mt-24 items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error outline-none"
      >
        <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
        <p>{toSentence(errors["base"])}</p>
      </div>
    )}
  </>
)

import { toSentence } from "#i18n/index.ts"
import { ActionForm, type ActionFormProps } from "#web/components/action-form.tsx"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { today } from "#web/lib/due-date.ts"

type Props<T> = Omit<ActionFormProps<T>, "children" | "className" | "method"> & { label: string; hint?: string }

/** Le formulaire des deux fenêtres (enregistrer, supprimer) : la date de la demande, jamais future, et les refus en tête. */
export function RequestedOnForm<T>({ label, hint, ...form }: Props<T>) {
  return (
    <ActionForm<T> {...form} className="space-y-5">
      {({ errors }) => (
        <>
          {errors["base"] && (
            <div role="alert" className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
              <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
              <p>{toSentence(errors["base"])}</p>
            </div>
          )}
          <Field name="requested_on" as="date" label={label} hint={hint} required max={today()} />
        </>
      )}
    </ActionForm>
  )
}

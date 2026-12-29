import { ActionForm, type ActionFormProps } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Field } from "#web/components/field.tsx"
import { today } from "#web/lib/due-date.ts"

type Props<T> = Omit<ActionFormProps<T>, "children" | "className" | "method"> & { label: string; hint?: string }

/** Le formulaire des deux fenêtres (enregistrer, supprimer) : la date de la demande, jamais future, et les refus en tête. */
export function RequestedOnForm<T>({ label, hint, ...form }: Props<T>) {
  return (
    <ActionForm<T> {...form} className="space-y-5">
      <Alert />
      <Field name="requested_on" as="date" label={label} hint={hint} required max={today()} />
    </ActionForm>
  )
}

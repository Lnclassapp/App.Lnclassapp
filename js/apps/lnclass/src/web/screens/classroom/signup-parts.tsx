import type { ComponentProps, ReactNode } from "react"
import { A } from "#web/components/a.tsx"
import { Button } from "#web/components/button.tsx"
import { FieldError, RequiredMark } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import type { Errors } from "#web/lib/api.ts"
import { cx } from "#web/lib/cx.ts"
import { FormContext, useForm, useFormField } from "#web/lib/forms.ts"
import type { SignupSteps } from "./use-signup-steps.ts"

const GENDERS = ["male", "female"] as const

/** Les erreurs du modèle, sous leurs champs : le formulaire redessiné après un refus a oublié les siennes. */
export const ModelErrors = ({ errors, children }: { errors: Errors; children: ReactNode }) => (
  <FormContext value={{ ...useForm(), errors }}>{children}</FormContext>
)

/** « ‹ Retour », « Étape N sur 3 », la barre en segments et la région qui annonce l'étape. */
export const SignupProgress = ({
  steps,
  back,
  counter,
  className,
}: {
  steps: SignupSteps
  back: string
  counter: string
  className?: string
}) => (
  <>
    <div className="flex min-h-tap items-center justify-between gap-3">
      <button
        type="button"
        id="signup-back"
        hidden={steps.step <= steps.first}
        onClick={steps.back}
        className="inline-flex min-h-tap items-center gap-1 rounded-ln pr-3 text-sm font-medium text-brand-strong focus-visible:outline-2 focus-visible:outline-brand"
      >
        <span aria-hidden="true">‹</span>
        {back}
      </button>
      <p id="signup-step-counter" className="ml-auto text-sm text-mute">
        {counter}
      </p>
    </div>
    <ol id="signup-progress" className={cx("mb-4 flex gap-1.5", className)} aria-hidden="true">
      {Array.from({ length: steps.total }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: des segments fixes, dans l'ordre
        <li key={index} className={cx("h-1.5 flex-1 rounded-full", index < steps.step ? "bg-brand" : "bg-line")} />
      ))}
    </ol>
    <p id="signup-live" className="sr-only" aria-live="polite">
      {steps.live}
    </p>
  </>
)

type StepProps = ComponentProps<"fieldset"> & { steps: SignupSteps; number: number; legend: string; hint: string }

/** Une étape : sa légende est son titre, et prend le focus à chaque changement d'étape. */
export const SignupStep = ({ steps, number, legend, hint, children, ...html }: StepProps) => (
  <fieldset {...html} {...steps.section(number)} className="min-w-0 space-y-4">
    <legend tabIndex={-1} className="mb-1 block text-base font-medium text-ink outline-none">
      {legend}
    </legend>
    <p className="mb-4 text-sm text-mute">{hint}</p>
    {children}
  </fieldset>
)

/** Un refus rouge ; avec `focused`, le focus et le défilement y vont, sous l'en-tête fixe. */
export const SignupRefusal = ({ id, focused = false, children }: { id: string; focused?: boolean; children: ReactNode }) => (
  <div
    id={id}
    role="alert"
    {...(focused && { tabIndex: -1, "data-autofocus": "" })}
    className={cx(
      "flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error",
      focused && "scroll-mt-24 outline-none",
    )}
  >
    <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
    <p>{children}</p>
  </div>
)

/** Un lien d'invitation qui ne vaut plus rien : un avertissement, pas une erreur. */
export const SignupLinkInvalid = ({ id, children }: { id: string; children: ReactNode }) => (
  <div id={id} role="alert" className="flex items-start gap-2 rounded-ln bg-warning-soft px-4 py-3 text-sm font-medium text-ink">
    <Icon name="exclamation-triangle" variant="mini" size="sm" className="mt-0.5 shrink-0 text-warning" />
    <p>{children}</p>
  </div>
)

/** Le genre en deux pastilles de 44 px ; le radio, sans apparence, couvre toute la pastille. */
export function GenderPills({ id, legend, label }: { id: string; legend: string; label: (gender: (typeof GENDERS)[number]) => string }) {
  const field = useFormField("gender")
  const errorId = `${field.id}_error`
  return (
    <fieldset id={id} className="space-y-1.5" aria-describedby={field.error ? errorId : undefined}>
      <legend className="mb-1.5 block text-sm font-medium text-ink">
        {legend}
        <RequiredMark />
      </legend>
      <div className="grid grid-cols-2 gap-3">
        {GENDERS.map((gender) => (
          <label
            key={gender}
            className="relative flex h-11 items-center justify-center rounded-full border border-line bg-white px-4 font-medium text-ink transition has-checked:border-brand has-checked:bg-brand has-checked:text-on-brand"
          >
            <input
              type="radio"
              id={`${field.id}_${gender}`}
              name={field.name}
              value={gender}
              defaultChecked={field.value === gender}
              required
              className="absolute inset-0 cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              aria-invalid={field.aria["aria-invalid"]}
            />
            {label(gender)}
          </label>
        ))}
      </div>
      {field.error && <FieldError id={errorId}>{field.error}</FieldError>}
    </fieldset>
  )
}

type SubmitProps = {
  id: string
  submit: string
  submitting: string
  terms: (links: { terms: ReactNode; privacy: ReactNode }) => ReactNode
  termsLink: string
  privacyLink: string
}

/** « Créer mon compte », puis les conditions sous le bouton. */
export function SignupSubmit({ id, submit, submitting, terms, termsLink, privacyLink }: SubmitProps) {
  const { pending } = useForm()
  const link = (href: string, text: string) => (
    <A href={href} className="text-brand-strong underline underline-offset-2">
      {text}
    </A>
  )
  return (
    <>
      <Button type="submit" size="lg" full id={id}>
        {pending ? submitting : submit}
      </Button>
      <p className="text-center text-xs text-mute">
        {terms({ terms: link("/conditions-utilisation", termsLink), privacy: link("/confidentialite", privacyLink) })}
      </p>
    </>
  )
}

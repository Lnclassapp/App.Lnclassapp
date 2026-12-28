import { type ComponentProps, type FormEvent, type ReactNode, useEffect, useRef, useState } from "react"
import type { Method } from "#web/lib/api.ts"
import { focusFirst } from "#web/lib/dialog.ts"
import { formBody } from "#web/lib/form-data.ts"
import { FormContext, type FormState } from "#web/lib/forms.ts"
import { type ActionOptions, useAction } from "#web/lib/use-action.ts"

export type ActionFormProps<T> = Omit<ComponentProps<"form">, "action" | "method" | "children"> &
  ActionOptions<T> & {
    /** L'adresse de Rails, sans `/api`. */
    action: string
    method?: Exclude<Method, "get">
    /** `form_with scope:` : le préfixe des noms et des identifiants ; le serveur reçoit les champs sans lui. */
    scope?: string | null
    /** Les valeurs de départ des champs, par nom. */
    values?: Readonly<Record<string, unknown>>
    /** `data-turbo-confirm` : la question posée avant l'envoi. */
    confirm?: string | undefined
    children?: ReactNode | ((form: FormState) => ReactNode)
  }

/**
 * `form_with` : envoie les champs en JSON (ou en formulaire dès qu'un fichier est choisi), une seule fois à la fois,
 * montre les erreurs sous les champs, puis suit la redirection ou relit la page.
 */
export function ActionForm<T = unknown>(props: ActionFormProps<T>) {
  const {
    action,
    method = "post",
    scope = null,
    values = {},
    confirm,
    children,
    onSuccess,
    onFailure,
    keepOpen,
    top,
    onSubmit,
    ...html
  } = props
  const { run, ...status } = useAction<T>({ onSuccess, onFailure, keepOpen, top })
  const [version, setVersion] = useState(0)
  const form = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (Object.keys(status.errors).length === 0 || !form.current) return
    // Rails ne rend jamais un code secret déjà saisi.
    for (const secret of form.current.querySelectorAll<HTMLInputElement>("input[type=password], input[data-secret]")) secret.value = ""
    focusFirst(form.current.closest("dialog") ?? document.body)
  }, [status.errors])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    onSubmit?.(event as never)
    if (event.defaultPrevented) return
    event.preventDefault()
    if (confirm !== undefined && !window.confirm(confirm)) return
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const body = formBody(new FormData(event.currentTarget, submitter), scope)
    const release = holdOutsideButton(event.currentTarget, submitter)
    const result = await run(submitter?.getAttribute("formaction") ?? action, { method, body })
    release()
    // Page relue : les champs repartent des valeurs du serveur, comme après le rendu de Turbo.
    if (result?.ok && !keepOpen) setVersion((current) => current + 1)
  }

  const state: FormState = { scope, values, ...status }
  return (
    <form
      {...html}
      key={version}
      ref={form}
      action={action}
      method="post"
      data-action-form=""
      aria-busy={status.pending || undefined}
      onSubmit={submit}
    >
      <FormContext value={state}>{typeof children === "function" ? children(state) : children}</FormContext>
    </form>
  )
}

/**
 * Un bouton du pied d'une fenêtre est hors du formulaire : il ne voit pas son état. Comme Turbo, il est désactivé pendant
 * l'envoi et montre son texte d'attente (`data-submits-with`).
 */
function holdOutsideButton(form: HTMLFormElement, submitter: HTMLElement | null): () => void {
  if (!(submitter instanceof HTMLButtonElement) || submitter.disabled || form.contains(submitter)) return () => {}
  const label = submitter.dataset["submitsWith"]
  const content = [...submitter.childNodes]
  submitter.disabled = true
  if (label) submitter.textContent = label
  return () => {
    submitter.disabled = false
    if (label) submitter.replaceChildren(...content)
  }
}

/** `button_to` : un formulaire d'un seul bouton ; `body` porte ses `params`. */
export function ButtonTo<T = unknown>({
  action,
  method,
  body = {},
  form,
  confirm,
  onSuccess,
  onFailure,
  keepOpen,
  top,
  children,
  ...button
}: Omit<ComponentProps<"button">, "form" | "type"> &
  ActionOptions<T> & {
    action: string
    method?: Exclude<Method, "get">
    body?: Readonly<Record<string, string>>
    /** Attributs du formulaire (`form: { class: … }`). */
    form?: Omit<ComponentProps<"form">, "action" | "method" | "children">
    confirm?: string
  }) {
  const actionProps = { onSuccess, onFailure, keepOpen, top }
  return (
    <ActionForm<T> className="button_to" {...form} {...actionProps} action={action} confirm={confirm} {...(method && { method })}>
      {({ pending }) => (
        <>
          <button {...button} type="submit" disabled={button.disabled || pending}>
            {children}
          </button>
          {Object.entries(body).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} autoComplete="off" />
          ))}
        </>
      )}
    </ActionForm>
  )
}

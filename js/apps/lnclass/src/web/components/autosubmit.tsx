import { type ReactNode, useEffect, useRef, useState } from "react"
import layouts from "#i18n/generated/shared/layouts.ts"
import { scope } from "#i18n/index.ts"
import { useForm } from "#web/lib/forms.ts"

const t = scope(layouts, "shared.autosubmit")

/** Le contrôleur `autosubmit`, autour du `Field` d'un code dans un `ActionForm` : l'envoi part dès le dernier chiffre. */
export function Autosubmit({ pattern, message = t(".sending"), children }: { pattern: RegExp; message?: string; children: ReactNode }) {
  const { pending, accepted } = useForm()
  const latest = useRef({ pattern, message, pending })
  latest.current = { pattern, message, pending }
  const status = useRef<HTMLParagraphElement>(null)
  const sent = useRef<string | null>(null)
  const [said, setSaid] = useState("")

  // Après la réponse, Rails redessine le formulaire : l'annonce s'efface et le même code peut repartir.
  useEffect(() => {
    if (pending || accepted) return
    sent.current = null
    setSaid("")
  }, [pending, accepted])

  // Écouté sans élément autour du champ : il casserait l'espacement du formulaire.
  useEffect(() => {
    const field = status.current?.previousElementSibling
    if (!(field instanceof HTMLElement)) return
    const check = ({ target }: Event) => {
      if (!(target instanceof HTMLInputElement) || !target.form) return
      const { pattern, message, pending } = latest.current
      const value = target.value.replace(/[\s-]/g, "")
      if (pending || value === sent.current || !pattern.test(value)) return
      if (target.form.checkValidity()) {
        sent.current = value
        setSaid(message)
      }
      target.form.requestSubmit()
    }
    field.addEventListener("input", check)
    return () => field.removeEventListener("input", check)
  }, [])

  return (
    <>
      {children}
      <p ref={status} className="sr-only" role="status" aria-live="polite">
        {said}
      </p>
    </>
  )
}

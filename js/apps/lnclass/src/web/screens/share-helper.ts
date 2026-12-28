import { createElement, type FormEvent } from "react"
import { Button, type ButtonProps } from "#web/components/button.tsx"
import { redirectOf } from "#web/lib/api.ts"
import { useAction } from "#web/lib/use-action.ts"

/**
 * `ui_outbound_button` : poste vers une route « enregistrer puis rediriger », puis ouvre dans un nouvel onglet l'adresse que le serveur
 * a composée (WhatsApp). La page reste telle quelle.
 */
export function OutboundButton({ path, ...button }: Omit<ButtonProps, "href" | "method" | "type"> & { path: string }) {
  const { run, pending } = useAction({ onSuccess: () => false })
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // L'onglet s'ouvre pendant l'appui, avant la réponse : plus tard, le navigateur le bloquerait.
    const tab = window.open("", "_blank")
    if (tab) tab.opener = null
    const result = await run(path)
    const target = result?.ok ? redirectOf(result.data) : null
    if (target === null) tab?.close()
    else if (tab) tab.location.replace(new URL(target, window.location.href).href)
    else window.location.assign(target)
  }
  return createElement(
    "form",
    { action: path, method: "post", target: "_blank", rel: "noopener", className: "contents", onSubmit: submit },
    createElement(Button, { ...button, type: "submit", disabled: pending }),
  )
}

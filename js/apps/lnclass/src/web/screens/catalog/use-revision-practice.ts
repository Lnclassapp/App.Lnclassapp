import { type InputEvent, useRef } from "react"
import { REQUEST_HEADER } from "#web/lib/api.ts"

/**
 * Le parcours invité dit une fois par essai que l'élève a commencé, à sa première interaction sur une réponse.
 * Rend le `onInput` du formulaire ; sans campagne ou sans jeton, rien n'est envoyé.
 */
export function useRevisionPractice(campaignPath: string | undefined, attempt: string | null) {
  const started = useRef<string | null>(null)
  return (event: InputEvent<HTMLFormElement>): void => {
    const field = event.target
    if (!campaignPath || !attempt || started.current === attempt) return
    if (!("name" in field) || typeof field.name !== "string" || !field.name.startsWith("answers[")) return
    started.current = attempt
    fetch(`/api/r/${campaignPath}/commencer`, {
      method: "POST",
      headers: { "Content-Type": "application/json", [REQUEST_HEADER]: "1" },
      body: JSON.stringify({ revision_attempt: attempt }),
      credentials: "same-origin",
      // Le signal part même si l'élève quitte aussitôt la page.
      keepalive: true,
    }).catch(() => {
      // La correction enregistre aussi « commencé » si le signal n'a pas été reçu.
    })
  }
}

import type { ReactNode } from "react"
import type { GenerationModel } from "#contracts/teams/crm/generations.ts"
import assistants from "#i18n/generated/teams/crm/assistants.ts"
import { scope } from "#i18n/index.ts"
import { ErrorState, LoadingState } from "#web/components/states.tsx"
import { useGenerationPoll } from "../use-generation-poll.ts"

const t = scope(assistants, "teams.crm.generations.generation")

type Props = {
  /** La réponse du serveur ; la suite se lit toute seule. */
  generation: GenerationModel
  /** « Réessayer » sur place ; sinon le lien envoie une écriture à `retryHref`. */
  onRetry?: (() => void) | undefined
  /** L'affichage de la réponse prête. */
  children: (generation: GenerationModel) => ReactNode
}

/** L'état d'une génération : attente, trop long, échec, puis la réponse. */
export function Generation({ generation: initial, onRetry, children }: Props) {
  const { generation, timedOut } = useGenerationPoll(initial)
  const { publicId, status, errorCode, retryHref, kind } = generation
  const retry = { retryLabel: t(".retry"), ...(retryHref && { retryHref, retryMethod: "post" as const }), ...(onRetry && { onRetry }) }
  const pending = status === "pending"
  return (
    <div id={`generation_${publicId}`} aria-live="polite" aria-busy={(pending && !timedOut) || undefined}>
      {pending && timedOut ? (
        <ErrorState title={t(".timed_out_title")} message={t(".timed_out_message")} {...retry} />
      ) : pending ? (
        <LoadingState label={t(`.waiting.${kind}`)} />
      ) : status === "failed" ? (
        <ErrorState title={t(".failed_title")} message={t(`.failed_messages.${errorCode ?? "provider_error"}`)} {...retry} />
      ) : (
        children(generation)
      )}
    </div>
  )
}

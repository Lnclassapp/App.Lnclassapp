import { useEffect, useState } from "react"
import type { GenerationModel } from "#contracts/teams/crm/generations.ts"
import { callApi, ScreenError } from "#web/lib/api.ts"

export const POLL_INTERVAL = 2_000
const TIMEOUT = 45_000
/** La dictée attend plus longtemps : le serveur laisse 90 s au modèle audio. */
const DICTATION_TIMEOUT = 120_000

type Poll = {
  publicId: string
  /** En millisecondes ; au-delà, l'attente s'arrête. */
  limit: number
  onChange: (generation: GenerationModel) => void
  onTimeout: () => void
}

/** Relit la génération toutes les 2 s, une lecture à la fois, tant qu'elle est en cours. Rend de quoi arrêter. */
export function pollGeneration({ publicId, limit, onChange, onTimeout }: Poll): () => void {
  const abort = new AbortController()
  let reading = false
  const stop = () => {
    clearInterval(ticker)
    clearTimeout(deadline)
    abort.abort()
  }
  const read = async () => {
    if (reading) return
    reading = true
    try {
      const { ok, body } = await callApi(`/teams/generations/${publicId}`, { signal: abort.signal })
      const generation = ok ? (body as GenerationModel) : null
      if (abort.signal.aborted || !generation || generation.status === "pending") return
      stop()
      onChange(generation)
    } catch (error) {
      // Une lecture ratée (réseau) : la suivante réessaie, jusqu'à la limite.
      if (!abort.signal.aborted && !(error instanceof ScreenError)) throw error
    } finally {
      reading = false
    }
  }
  const ticker = setInterval(() => void read(), POLL_INTERVAL)
  const deadline = setTimeout(() => {
    stop()
    onTimeout()
  }, limit)
  return stop
}

/** Une génération suivie jusqu'à sa fin. `initial` : la réponse du serveur ; un nouvel objet relance l'attente. */
export function useGenerationPoll(initial: GenerationModel): { generation: GenerationModel; timedOut: boolean } {
  const [state, setState] = useState({ initial, generation: initial, timedOut: false })
  const current = state.initial === initial ? state : { initial, generation: initial, timedOut: false }
  const { publicId, kind, status } = initial

  // biome-ignore lint/correctness/useExhaustiveDependencies: `initial`, un nouvel objet, relance l'attente de la même génération
  useEffect(() => {
    if (status !== "pending") return
    return pollGeneration({
      publicId,
      limit: kind === "dictation" ? DICTATION_TIMEOUT : TIMEOUT,
      onChange: (generation) => setState({ initial, generation, timedOut: false }),
      onTimeout: () => setState({ initial, generation: initial, timedOut: true }),
    })
  }, [initial])
  return { generation: current.generation, timedOut: current.timedOut }
}

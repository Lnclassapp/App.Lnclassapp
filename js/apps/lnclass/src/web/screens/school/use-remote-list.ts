import { useCallback, useEffect, useRef, useState } from "react"
import { callApi, ScreenError } from "#web/lib/api.ts"

export type LoadFailure = "rate_limited" | "failed"

type Content<T> = {
  data: T | null
  failure: LoadFailure | null
  /** Vrai tant que c'est la liste venue avec la page : elle seule porte l'erreur du champ. */
  initial: boolean
}

export type RemoteList<T> = Content<T> & {
  /** L'ancienne liste reste affichée, estompée, jusqu'à l'arrivée de la suivante. */
  loading: boolean
  load(path: string): void
  clear(): void
  retry(): void
}

const EMPTY = { data: null, failure: null, initial: false }

/** Une liste relue de l'API, comme un cadre Turbo : la dernière demande gagne. `onArrival` suit chaque liste ou échec affiché. */
export function useRemoteList<T>(initial: T | null, onArrival?: (failure: LoadFailure | null) => void): RemoteList<T> {
  const [content, setContent] = useState<Content<T>>({ data: initial, failure: null, initial: true })
  const [loading, setLoading] = useState(false)
  const request = useRef<AbortController | null>(null)
  const source = useRef<string | null>(null)
  const arrival = useRef(onArrival)
  arrival.current = onArrival

  const load = useCallback((path: string) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    source.current = path
    setLoading(true)
    void read<T>(path, controller.signal).then((next) => {
      if (controller.signal.aborted) return
      setLoading(false)
      setContent({ ...next, initial: false })
      arrival.current?.(next.failure)
    })
  }, [])

  const clear = useCallback(() => {
    request.current?.abort()
    source.current = null
    setLoading(false)
    setContent(EMPTY)
  }, [])

  const retry = useCallback(() => {
    if (source.current !== null) load(source.current)
  }, [load])

  useEffect(() => () => request.current?.abort(), [])
  return { ...content, loading, load, clear, retry }
}

async function read<T>(path: string, signal: AbortSignal): Promise<Omit<Content<T>, "initial">> {
  try {
    const { ok, status, body } = await callApi(path, { signal })
    if (ok) return { data: body as T, failure: null }
    return { data: null, failure: status === 429 ? "rate_limited" : "failed" }
  } catch (error) {
    if (error instanceof ScreenError || signal.aborted) return { data: null, failure: "failed" }
    throw error
  }
}
